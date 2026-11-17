/**
 * TUMA RUNNER SERVICE
 * Handles runner profile, matching, and nearby runner discovery
 */

import { db } from '../lib/firebase';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import { RunnerPublicProfile, OnlineServiceProfile } from '../types';

/**
 * Calculate Haversine distance between two coordinates
 * Returns distance in kilometers
 */
function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Runner Service - Comprehensive runner operations
 */
export const RunnerService = {
  /**
   * Get a runner's public profile
   */
  async getRunnerProfile(runnerId: string): Promise<RunnerPublicProfile | null> {
    try {
      const docRef = doc(db, 'users', runnerId);
      const docSnap = await getDoc(docRef);

      if (!docSnap.exists()) {
        return null;
      }

      const data = docSnap.data();

      // Map user data to RunnerPublicProfile
      return {
        runnerId: data.uid,
        fullName: data.fullName,
        publicDisplayName: data.fullName,
        avatarUrl: data.profilePhotoUrl,
        profilePhotoUrl: data.idVerificationPhotoUrl,
        location: {
          city: data.cityHub,
          area: data.preferredArea,
        },
        transportMethods: data.transportMethods || [],
        rating: data.averageRating || 0,
        reviewsCount: data.totalReviews || 0,
        completedTasksCount: data.completedTasks || 0,
        responseTimeMinutes: data.averageResponseTime || 5,
        isVerified: data.identityVerificationStatus === 'approved',
        verificationBadgeUrl: data.verificationBadgeUrl,
        publicBio: data.publicBio || data.fullName,
        specialities: data.specialities || [],
        offersOnlineServices: data.offersOnlineServices || false,
        onlineServiceHourlyRate: data.onlineServiceHourlyRate,
        onlineServiceCategories: data.onlineServiceCategories || [],
        ratings: {
          communication: data.ratingBreakdown?.communication || 0,
          reliability: data.ratingBreakdown?.reliability || 0,
          quality: data.ratingBreakdown?.quality || 0,
          speed: data.ratingBreakdown?.speed || 0,
        },
      };
    } catch (error) {
      console.error('Error fetching runner profile:', error);
      return null;
    }
  },

  /**
   * Get runner's online service profile
   */
  async getOnlineServiceProfile(
    runnerId: string
  ): Promise<OnlineServiceProfile | null> {
    try {
      const docRef = doc(db, 'online_provider_profiles', runnerId);
      const docSnap = await getDoc(docRef);

      if (!docSnap.exists()) {
        return null;
      }

      return docSnap.data() as OnlineServiceProfile;
    } catch (error) {
      console.error('Error fetching online service profile:', error);
      return null;
    }
  },

  /**
   * Fetch nearby runners based on location
   * Uses Haversine distance calculation
   */
  async fetchNearbyRunners(
    pickupLatitude: number,
    pickupLongitude: number,
    radiusKm: number = 5,
    limit: number = 5
  ): Promise<(RunnerPublicProfile & { distanceKm: number })[]> {
    try {
      // Query runners in the city/area (would need geohashing for production)
      // For now, fetch all approved runners and filter by distance
      const runnersRef = collection(db, 'users');
      const q = query(
        runnersRef,
        where('role', '==', 'runner'),
        where('accountStatus', '==', 'active'),
        where('identityVerificationStatus', '==', 'approved')
      );

      const querySnapshot = await getDocs(q);
      const nearbyRunners: (RunnerPublicProfile & { distanceKm: number })[] = [];

      for (const docSnap of querySnapshot.docs) {
        const runnerData = docSnap.data();

        // Check if runner has location data
        if (!runnerData.location || !runnerData.location.latitude) {
          continue;
        }

        const distance = haversineDistance(
          pickupLatitude,
          pickupLongitude,
          runnerData.location.latitude,
          runnerData.location.longitude
        );

        // Filter by radius
        if (distance <= radiusKm) {
          const profile = await this.getRunnerProfile(docSnap.id);
          if (profile) {
            nearbyRunners.push({
              ...profile,
              distanceKm: distance,
            });
          }
        }
      }

      // Sort by rating (descending) then by distance (ascending)
      nearbyRunners.sort((a, b) => {
        if (b.rating !== a.rating) {
          return b.rating - a.rating;
        }
        return a.distanceKm - b.distanceKm;
      });

      return nearbyRunners.slice(0, limit);
    } catch (error) {
      console.error('Error fetching nearby runners:', error);
      return [];
    }
  },

  /**
   * Fetch available runners by category and city
   */
  async fetchRunnersForCategory(
    category: string,
    city: string,
    limit: number = 10
  ): Promise<RunnerPublicProfile[]> {
    try {
      const runnersRef = collection(db, 'users');
      const q = query(
        runnersRef,
        where('role', '==', 'runner'),
        where('accountStatus', '==', 'active'),
        where('cityHub', '==', city),
        where('identityVerificationStatus', '==', 'approved')
      );

      const querySnapshot = await getDocs(q);
      const runners: RunnerPublicProfile[] = [];

      for (const docSnap of querySnapshot.docs) {
        const profile = await this.getRunnerProfile(docSnap.id);
        if (profile) {
          runners.push(profile);
        }
      }

      // Sort by rating descending
      runners.sort((a, b) => b.rating - a.rating);

      return runners.slice(0, limit);
    } catch (error) {
      console.error('Error fetching runners for category:', error);
      return [];
    }
  },

  /**
   * Search runners by name or speciality
   */
  async searchRunners(searchQuery: string, limit: number = 10): Promise<RunnerPublicProfile[]> {
    try {
      // This would ideally use Firestore full-text search or Algolia
      // For now, fetch all and filter (not scalable for production)
      const runnersRef = collection(db, 'users');
      const q = query(
        runnersRef,
        where('role', '==', 'runner'),
        where('accountStatus', '==', 'active')
      );

      const querySnapshot = await getDocs(q);
      const runners: RunnerPublicProfile[] = [];
      const queryLower = searchQuery.toLowerCase();

      for (const docSnap of querySnapshot.docs) {
        const data = docSnap.data() as Record<string, any>;
        const name = (data.fullName || '').toLowerCase();
        const bio = (data.publicBio || '').toLowerCase();

        if (name.includes(queryLower) || bio.includes(queryLower)) {
          const profile = await this.getRunnerProfile(docSnap.id);
          if (profile) {
            runners.push(profile);
          }
        }
      }

      runners.sort((a, b) => b.rating - a.rating);
      return runners.slice(0, limit);
    } catch (error) {
      console.error('Error searching runners:', error);
      return [];
    }
  },

  /**
   * Get top-rated runners
   */
  async getTopRatedRunners(city?: string, limit: number = 10): Promise<RunnerPublicProfile[]> {
    try {
      const runnersRef = collection(db, 'users');
      let q;

      if (city) {
        q = query(
          runnersRef,
          where('role', '==', 'runner'),
          where('accountStatus', '==', 'active'),
          where('cityHub', '==', city)
        );
      } else {
        q = query(
          runnersRef,
          where('role', '==', 'runner'),
          where('accountStatus', '==', 'active')
        );
      }

      const querySnapshot = await getDocs(q);
      const runners: RunnerPublicProfile[] = [];

      for (const docSnap of querySnapshot.docs) {
        const profile = await this.getRunnerProfile(docSnap.id);
        if (profile && profile.rating > 0) {
          runners.push(profile);
        }
      }

      // Sort by rating (descending) then by reviews (descending)
      runners.sort((a, b) => {
        if (b.rating !== a.rating) {
          return b.rating - a.rating;
        }
        return b.reviewsCount - a.reviewsCount;
      });

      return runners.slice(0, limit);
    } catch (error) {
      console.error('Error fetching top-rated runners:', error);
      return [];
    }
  },

  /**
   * Get runners offering online services
   */
  async getOnlineServiceRunners(
    category?: string,
    limit: number = 10
  ): Promise<RunnerPublicProfile[]> {
    try {
      const runnersRef = collection(db, 'users');
      const q = query(
        runnersRef,
        where('role', '==', 'runner'),
        where('accountStatus', '==', 'active'),
        where('offersOnlineServices', '==', true)
      );

      const querySnapshot = await getDocs(q);
      const runners: RunnerPublicProfile[] = [];

      for (const docSnap of querySnapshot.docs) {
        const data = docSnap.data();

        // Filter by category if provided
        if (category && !data.onlineServiceCategories?.includes(category)) {
          continue;
        }

        const profile = await this.getRunnerProfile(docSnap.id);
        if (profile) {
          runners.push(profile);
        }
      }

      runners.sort((a, b) => b.rating - a.rating);
      return runners.slice(0, limit);
    } catch (error) {
      console.error('Error fetching online service runners:', error);
      return [];
    }
  },

  /**
   * Get runner's rating breakdown
   */
  getRatingBreakdownText(profile: RunnerPublicProfile): string {
    const ratings = [
      { label: 'Communication', value: profile.ratings.communication },
      { label: 'Reliability', value: profile.ratings.reliability },
      { label: 'Quality', value: profile.ratings.quality },
      { label: 'Speed', value: profile.ratings.speed },
    ];

    return ratings
      .map(r => `${r.label}: ${r.value.toFixed(1)}/5`)
      .join(' • ');
  },

  /**
   * Format runner info for display
   */
  formatRunnerInfo(profile: RunnerPublicProfile): string {
    const parts = [];

    if (profile.isVerified) {
      parts.push('✓ Verified');
    }

    if (profile.completedTasksCount > 0) {
      parts.push(`${profile.completedTasksCount} tasks`);
    }

    if (profile.rating > 0) {
      parts.push(`⭐ ${profile.rating.toFixed(1)}`);
    }

    return parts.join(' • ');
  },
};

export default RunnerService;
