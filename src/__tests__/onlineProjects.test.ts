import { describe, it, expect } from 'vitest';
import { OnlineProjectService, MINIMUM_ONLINE_SERVICE_FEE_MWK } from '../services/onlineProject.service';

describe('TUMA Stage 6: Online Services Workflow & Pricing Tests', () => {
  it('enforces minimum K5,000 platform fee for online project quotations', () => {
    const lowFeeCalc = OnlineProjectService.calculateQuotationTotal(10000); // 15% is 1500, but min is 5000
    expect(lowFeeCalc.tumaServiceFeeMWK).toBe(MINIMUM_ONLINE_SERVICE_FEE_MWK);
    expect(lowFeeCalc.totalAmountMWK).toBe(10000 + MINIMUM_ONLINE_SERVICE_FEE_MWK);
  });

  it('calculates 15% platform fee correctly when professional fee is high', () => {
    const highFeeCalc = OnlineProjectService.calculateQuotationTotal(60000); // 15% of 60000 = 9000
    expect(highFeeCalc.tumaServiceFeeMWK).toBe(9000);
    expect(highFeeCalc.totalAmountMWK).toBe(69000);
  });

  it('separates provider professional charge from TUMA platform service fee', () => {
    const profFee = 45000;
    const { tumaServiceFeeMWK, totalAmountMWK } = OnlineProjectService.calculateQuotationTotal(profFee);
    
    expect(tumaServiceFeeMWK).toBeGreaterThanOrEqual(MINIMUM_ONLINE_SERVICE_FEE_MWK);
    expect(totalAmountMWK).toBe(profFee + tumaServiceFeeMWK);
  });
});
