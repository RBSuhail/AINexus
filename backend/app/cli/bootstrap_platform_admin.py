import argparse
import asyncio
import json
import os
import sys
from getpass import getpass
from pathlib import Path
from secrets import token_urlsafe
from typing import TextIO
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.errors import Conflict
from app.database.session import session_factory
from app.repositories.platform_admin import PlatformAdminRepository
from app.repositories.users import UserRepository
from app.schemas.auth import Credentials
from app.services.platform_admin import PlatformAdminProvisioner


async def provision(credentials: Credentials, destination: TextIO | None) -> UUID:
    async with session_factory() as session, session.begin():
        setup = PlatformAdminProvisioner(PlatformAdminRepository(session), UserRepository(session))
        user_id = await setup.create(credentials)
        if destination is not None:
            json.dump(
                {
                    "login": credentials.email.lower(),
                    "user_id": str(user_id),
                    "password": credentials.password.get_secret_value(),
                },
                destination,
                indent=2,
            )
            destination.write("\n")
            destination.flush()
            os.fsync(destination.fileno())
    return user_id


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create the single AI Nexus platform administrator."
    )
    parser.add_argument("--email", required=True, help="A new email to use as the account login")
    parser.add_argument(
        "--credentials-file",
        type=Path,
        help="Generate a random password and write it to a new private file",
    )
    args = parser.parse_args()

    if args.credentials_file is None:
        if not sys.stdin.isatty():
            parser.error("Use an interactive terminal or supply --credentials-file")
        password = getpass("New platform administrator password: ")
        if password != getpass("Confirm password: "):
            parser.error("The passwords do not match")
    else:
        password = token_urlsafe(32)

    try:
        credentials = Credentials.model_validate({"email": args.email, "password": password})
    except ValidationError:
        parser.error("Supply a valid email and use a password between 12 and 128 characters")

    destination = None
    try:
        if args.credentials_file is not None:
            descriptor = os.open(args.credentials_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            destination = os.fdopen(descriptor, "w", encoding="utf-8")
        user_id = asyncio.run(provision(credentials, destination))
    except (Conflict, OSError, SQLAlchemyError, KeyboardInterrupt) as error:
        if destination is not None:
            # After writing the file, a database disconnect may leave the commit outcome unknown.
            # Keep the private file in that case so the operator can still recover the login.
            recoverable = (
                isinstance(error, (SQLAlchemyError, KeyboardInterrupt)) and destination.tell() > 0
            )
            destination.close()
            if recoverable:
                sys.exit(
                    f"Setup could not confirm the database commit. Credentials remain in {args.credentials_file}."
                )
            args.credentials_file.unlink(missing_ok=True)
        if isinstance(error, Conflict):
            sys.exit(str(error))
        if isinstance(error, FileExistsError):
            sys.exit("The credentials file already exists. Choose a new path.")
        if isinstance(error, OSError):
            sys.exit("Could not write the credentials file.")
        sys.exit(
            "Platform administrator setup did not complete. Check the database and migrations."
        )
    finally:
        if destination is not None:
            destination.close()

    print(f"Platform administrator created: {credentials.email.lower()} ({user_id})")
    if args.credentials_file is not None:
        print(f"Credentials saved to {args.credentials_file}")


if __name__ == "__main__":
    main()
