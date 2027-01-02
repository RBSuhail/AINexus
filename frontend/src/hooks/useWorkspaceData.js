import { useQuery } from '@tanstack/react-query';

export const workspaceKeys = {
  capabilities: (userId) => ['workspace-capabilities', userId],
  organizations: (userId) => ['workspace-organizations', userId],
  projects: (userId, organizationId) => ['workspace-projects', userId, organizationId],
};

export function useWorkspaceCapabilities(userId, api) {
  return useQuery({
    queryKey: workspaceKeys.capabilities(userId),
    queryFn: ({ signal }) => api.organizations.capabilities(signal),
    retry: false,
  });
}

export function useOrganizations(userId, api) {
  return useQuery({
    queryKey: workspaceKeys.organizations(userId),
    queryFn: ({ signal }) => api.organizations.list(signal),
    retry: false,
  });
}

export function useProjects(userId, organizationId, api) {
  return useQuery({
    queryKey: workspaceKeys.projects(userId, organizationId),
    queryFn: ({ signal }) => api.projects.list(organizationId, signal),
    enabled: Boolean(organizationId),
    retry: false,
  });
}
