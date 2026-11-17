/**
 * TUMA Transport Tariff Service
 * Handles lookup and calculation of dynamic transport fares based on city, mode, and distance
 * Phase 2: Transport Tariff Configuration
 */

import { MalawiCity, TransportMode, TransportTariff, DistanceBand, TransportFareEstimate } from '../types';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';

export interface FareLookupParams {
  city: MalawiCity | string;
  transportMode: TransportMode;
  distanceKm: number;
  additionalStops?: number;
  area?: string;
}

export class TransportTariffService {
  /**
   * Retrieve active transport tariff for a city and transport mode
   * Falls back to approved default bands if no tariff found
   */
  public static async getActiveTariff(city: string, transportMode: TransportMode): Promise<TransportTariff | null> {
    try {
      const getTariff = httpsCallable<
        { city: string; transportMode: TransportMode; area?: string },
        { tariff: TransportTariff | null }
      >(functions, 'getActiveTariff');

      const response = await getTariff({ city, transportMode });
      return response.data.tariff || null;
    } catch (error) {
      console.error('[TransportTariffService] Failed to fetch active tariff:', error);
      return null;
    }
  }

  /**
   * Calculate transport fare based on distance, mode, and approved tariff
   * Returns breakdown of approach journey, task journey, and additional charges
   */
  public static calculateTransportFare(params: FareLookupParams): TransportFareEstimate {
    const { city, transportMode, distanceKm, additionalStops = 0 } = params;

    // Approved fallback distance bands (K1,500–K6,500 per owner confirmation)
    // Used when tariff lookup fails or during estimation before final lookup
    const fallbackBands = [
      { minKm: 0, maxKm: 2, farePerKmMWK: 750 },      // Same area: ~K1,500 for 2km
      { minKm: 2.01, maxKm: 5, farePerKmMWK: 500 },   // Short trip: ~K2,500 for 5km
      { minKm: 5.01, maxKm: 10, farePerKmMWK: 400 },  // Medium trip: ~K4,000 for 10km
      { minKm: 10.01, maxKm: 20, farePerKmMWK: 325 }, // Longer trip: ~K6,500 for 20km
      { minKm: 20.01, maxKm: Infinity, farePerKmMWK: 350 }, // Beyond 20km: K350/km
    ];

    // Find appropriate fare band
    const band = fallbackBands.find(b => distanceKm >= b.minKm && distanceKm <= b.maxKm);
    if (!band) {
      console.warn(`[TransportTariffService] No fare band found for ${distanceKm}km`);
      return this.createFallbackEstimate();
    }

    // Calculate task journey fare
    const taskJourneyFare = Math.round(distanceKm * band.farePerKmMWK);

    // Approach journey (fixed allowance if configured, else included in task journey)
    const approachJourneyFare = 500; // Default approach allowance

    // Additional stops
    const additionalStopsCharge = additionalStops * 750; // K750 per additional stop

    return {
      approachJourneyFareMWK: approachJourneyFare,
      taskJourneyFareMWK: taskJourneyFare,
      additionalStopsChargesMWK: additionalStopsCharge,
      totalTransportFeeMWK: approachJourneyFare + taskJourneyFare + additionalStopsCharge,
      transportMode,
      tariffVersion: 1,
      tariffId: 'fallback_approved',
      calculatedAt: new Date().toISOString(),
      note: 'Fallback approved distance bands (tariff not yet configured)',
    };
  }

  /**
   * Create a fallback estimate when tariff lookup fails completely
   */
  private static createFallbackEstimate(): TransportFareEstimate {
    // Safe default: K2,500 (approved short_trip distance band)
    return {
      approachJourneyFareMWK: 500,
      taskJourneyFareMWK: 2000,
      additionalStopsChargesMWK: 0,
      totalTransportFeeMWK: 2500,
      transportMode: 'public_transport',
      tariffVersion: 0,
      tariffId: 'fallback_safe',
      calculatedAt: new Date().toISOString(),
      note: 'Safe fallback estimate (tariff lookup unavailable)',
    };
  }

  /**
   * Find applicable distance band within a tariff
   */
  public static findApplicableBand(tariff: TransportTariff, distanceKm: number): DistanceBand | null {
    return tariff.distanceBands.find(
      band => distanceKm >= band.minKm && distanceKm <= band.maxKm
    ) || null;
  }

  /**
   * Calculate fare from tariff data (used when tariff is already loaded)
   */
  public static calculateFareFromTariff(
    tariff: TransportTariff,
    distanceKm: number,
    additionalStops: number = 0
  ): TransportFareEstimate {
    const band = this.findApplicableBand(tariff, distanceKm);

    if (!band) {
      console.warn(`[TransportTariffService] No applicable band in tariff ${tariff.id} for ${distanceKm}km`);
      return this.createFallbackEstimate();
    }

    // Use distance band one-way fare directly
    const taskJourneyFare = band.oneWayFareMWK;
    const approachJourneyFare = tariff.approachJourneyAllowanceMWK || 500;
    const additionalStopsCharge = (tariff.additionalStopChargeMWK || 750) * additionalStops;

    return {
      approachJourneyFareMWK: approachJourneyFare,
      taskJourneyFareMWK: taskJourneyFare,
      additionalStopsChargesMWK: additionalStopsCharge,
      totalTransportFeeMWK: approachJourneyFare + taskJourneyFare + additionalStopsCharge,
      transportMode: tariff.transportMode as TransportMode,
      tariffVersion: tariff.version,
      tariffId: tariff.id || 'unknown',
      calculatedAt: new Date().toISOString(),
    };
  }
}
