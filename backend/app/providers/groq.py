from app.providers.openai import OpenAIChatProvider

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"


class GroqChatProvider(OpenAIChatProvider):
    chat_url = GROQ_CHAT_URL
