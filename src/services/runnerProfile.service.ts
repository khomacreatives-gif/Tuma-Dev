import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import { PublicRunnerProfile } from '../types';

interface RunnerProfileListResponse {
  profiles: PublicRunnerProfile[];
}

interface AssignedRunnerProfileResponse {
  profile: PublicRunnerProfile;
}

export class RunnerProfileService {
  public static async listPublicProfiles(cityHub?: string): Promise<PublicRunnerProfile[]> {
    const listProfiles = httpsCallable<{ cityHub?: string }, RunnerProfileListResponse>(
      functions,
      'listPublicRunnerProfiles'
    );
    const response = await listProfiles(cityHub ? { cityHub } : {});
    if (!Array.isArray(response.data.profiles)) {
      throw new Error('TUMA returned an invalid runner profile list.');
    }
    return response.data.profiles;
  }

  public static async getAssignedProfile(taskId: string): Promise<PublicRunnerProfile> {
    const getProfile = httpsCallable<{ taskId: string }, AssignedRunnerProfileResponse>(
      functions,
      'getAssignedRunnerProfile'
    );
    const response = await getProfile({ taskId });
    if (!response.data.profile || typeof response.data.profile.displayName !== 'string') {
      throw new Error('TUMA returned an invalid assigned runner profile.');
    }
    return response.data.profile;
  }
}
