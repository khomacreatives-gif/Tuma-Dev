import { auth } from '../lib/firebase';
import { PublicRunnerProfile } from '../types';

interface RunnerProfileListResponse {
  profiles: PublicRunnerProfile[];
}

interface AssignedRunnerProfileResponse {
  profile: PublicRunnerProfile;
}

/**
 * Authenticated JSON request against the Netlify API. These flows used
 * Firebase callables until the Netlify-only migration; the endpoints are
 * ports of the same logic (netlify/functions/list-public-runner-profiles.mjs,
 * get-assigned-runner-profile.mjs).
 */
async function authedJsonRequest<T>(path: string, body: unknown): Promise<T> {
  const currentUser = auth.currentUser;
  const token = currentUser ? await currentUser.getIdToken() : '';
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.message === 'string' && data.message ? data.message : 'Request failed. Please try again.');
  }
  return data as T;
}

export class RunnerProfileService {
  public static async listPublicProfiles(cityHub?: string): Promise<PublicRunnerProfile[]> {
    const data = await authedJsonRequest<RunnerProfileListResponse>(
      '/api/list-public-runner-profiles',
      cityHub ? { cityHub } : {}
    );
    if (!Array.isArray(data.profiles)) {
      throw new Error('TUMA returned an invalid runner profile list.');
    }
    return data.profiles;
  }

  public static async getAssignedProfile(taskId: string): Promise<PublicRunnerProfile> {
    const data = await authedJsonRequest<AssignedRunnerProfileResponse>(
      '/api/get-assigned-runner-profile',
      { taskId }
    );
    if (!data.profile || typeof data.profile.displayName !== 'string') {
      throw new Error('TUMA returned an invalid assigned runner profile.');
    }
    return data.profile;
  }
}
