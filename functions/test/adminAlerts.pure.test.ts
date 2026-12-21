import { describe, expect, it } from 'vitest';
import { paymentReceiptAlert, socialProofAlert, vendorApplicationAlert } from '../src/adminAlerts.pure';

describe('admin alerts', () => {
  it('describes an IG/FB unlock request', () => {
    const text = socialProofAlert(
      { unlockType: 'custom-template', postUrl: 'https://www.instagram.com/stories/x/1', screenshotUrl: 'https://x/y.jpg' },
      '示範婚禮',
    );
    expect(text).toContain('IG/FB 免費解鎖申請');
    expect(text).toContain('解鎖：自訂電子喜帖');
    expect(text).toContain('婚禮：示範婚禮');
    expect(text).toContain('連結：https://www.instagram.com/stories/x/1');
    expect(text).toContain('有附截圖');
  });

  it('drops links that are not https', () => {
    const text = socialProofAlert({ unlockType: 'custom-template', postUrl: 'javascript:alert(1)' }, '');
    expect(text).not.toContain('javascript');
    expect(text).toContain('婚禮：（未揀）');
  });

  it('flags a receipt whose amount differs from the price', () => {
    const text = paymentReceiptAlert(
      { unlockType: 'premium', amount: 90, expectedAmount: 99, paymentMethod: 'payme', reference: 'R1' },
      '示範婚禮',
    );
    expect(text).toContain('項目：Premium');
    expect(text).toContain('金額：HK$90（應收 HK$99）');
    expect(text).toContain('付款方式：PayMe');
    expect(text).toContain('參考編號：R1');
  });

  it('shows a matching amount plainly', () => {
    const text = paymentReceiptAlert({ unlockType: 'custom-template', amount: 49, expectedAmount: 49, paymentMethod: 'fps' }, 'A');
    expect(text).toContain('金額：HK$49\n');
  });
});

describe('vendor application alert', () => {
  it('lists what the admin needs to review', () => {
    const text = vendorApplicationAlert({
      name: '示範花藝',
      category: 'florist',
      subcategory: 'bouquet',
      serviceArea: ['港島', '九龍'],
      priceMin: 1200,
      priceMax: 5000,
      portfolio: ['https://x/1.jpg', 'https://x/2.jpg'],
      status: 'pending',
    });
    expect(text).toContain('🏪 新商戶申請');
    expect(text).toContain('名稱：示範花藝');
    expect(text).toContain('類別：florist · bouquet');
    expect(text).toContain('服務地區：港島、九龍');
    expect(text).toContain('價錢：HK$1200–5000');
    expect(text).toContain('作品相：2 張');
    expect(text).toContain('商戶控制台');
  });

  it('copes with a bare application and marks claimed seed pages', () => {
    const text = vendorApplicationAlert({ status: 'pending', originalSlug: 'seed-1', openEnded: true, priceMin: 800 });
    expect(text).toContain('名稱：（冇填）');
    expect(text).toContain('價錢：HK$800–以上');
    expect(text).toContain('作品相：0 張');
    expect(text).toContain('認領咗預設商戶專頁');
  });
});
