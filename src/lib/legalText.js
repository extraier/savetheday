// Text of /vendor-terms and /privacy. Loaded only when one of those pages opens.
//
// Each section is [heading, ...blocks]. A string block is a paragraph, an array
// block is a list, and a [label, text] list item shows the label in bold.
//
// No prices here: the Android app opens these pages and must not show prices.
// Change EFFECTIVE when the meaning of the text changes.

import { SUPPORT_EMAIL } from './accountDeletionCopy';

export const EFFECTIVE = { zh: '2026 年 12 月 18 日', en: '18 December 2026' };

const DELETE_URL = 'savetheday.io/delete-account';

const vendorTermsZh = [
  [
    '',
    'Save The Day（savetheday.io）是在香港營運的婚禮籌備平台（下稱「平台」或「我們」）。你申請或使用商戶帳戶，即表示同意本條款。',
  ],
  [
    '1. 平台的角色',
    '平台讓新人搜尋婚禮商戶、傳送訊息和索取報價。服務合約由你和新人直接訂立，我們不是合約一方，也不代收服務費用。我們不保證你會收到任何數目的查詢、報價或生意。',
  ],
  [
    '2. 申請及審批',
    [
      '你須年滿 18 歲，並有權代表所申請的商戶。',
      '你提供的資料必須真實、準確，並在有變時更新。',
      '每份申請都要經審批才會公開。我們可以拒絕申請，或者要求補充資料。',
      '請妥善保管登入資料。如懷疑帳戶被他人使用，請立即通知我們。',
    ],
  ],
  [
    '3. 預先加入的商戶資料',
    '部分商戶的公開業務資料已預先加入商戶指南。如果你是該商戶，可以認領專頁，或者要求更正或移除。我們會在 7 個工作天內處理。',
  ],
  [
    '4. 你上載的內容',
    [
      '作品的版權仍然屬於你或原有的權利人。',
      '你允許我們在平台上儲存、調整大小、展示你的內容，以及用於介紹你的商戶專頁。你移除內容或刪除帳戶後，這項許可即告終止，但備份需要合理時間清除。',
      '你確認已取得所需授權，包括攝影師的許可，以及相中可辨認人士的同意。',
      '不可上載侵權、虛假、誤導、違法或令人反感的內容。',
    ],
  ],
  [
    '5. 報價及與新人聯絡',
    [
      '價錢和服務範圍必須清楚，不可隱瞞必要收費。',
      '平台提供的新人資料，只可用來回覆該次查詢或提供已同意的服務。不可出售、轉交他人，或在未經同意下用作其他推廣。',
      '不可發送濫發訊息，不可操控評分、瀏覽量或查詢數字。',
    ],
  ],
  [
    '6. 收費',
    [
      '平台現時免費，也不會從成交中抽取佣金。',
      '日後開始收取方案費用時，你會先獲得 Pro 免費試用。試用期最少 90 日，並會在你收到最少 3 個新人查詢後才完結。我們會在完結前以電郵通知你。',
      '試用完結後，帳戶會轉為免費的基本版。我們不會自動扣款。',
      '付費方案只有在你主動付款後才會生效，價錢以付款前向你顯示的為準，到期後不會自動續費。',
      '付款後 7 日內，你可以申請全數退款。',
      '如日後調整價錢或引入佣金，我們會在最少 30 日前通知。已付款的期間不受影響。',
    ],
  ],
  [
    '7. 暫停及終止',
    `你可以隨時在 ${DELETE_URL} 刪除帳戶。如果你違反本條款、提供虛假資料，或對其他用戶構成風險，我們可以隱藏內容、暫停或終止帳戶。除非情況緊急或法律不容許，我們會說明原因，並讓你回應。`,
  ],
  [
    '8. 服務及責任',
    '我們會以合理的謹慎營運平台，但不能保證服務永不中斷或沒有錯誤。請自行保留作品原檔及重要訊息。在法律容許的範圍內，我們不會為你和新人之間的爭議，或間接的生意損失負責。本條款不會排除或限制法律不容許排除的責任。',
  ],
  [
    '9. 修改條款',
    '如有重大修改，我們會在生效前最少 30 日，以電郵或在平台內通知。你不同意的話，可以在生效前停止使用並刪除帳戶。',
  ],
  [
    '10. 適用法律及聯絡',
    `本條款受香港特別行政區法律管轄，爭議由香港法院處理。中英文版本如有不一致，以中文版為準。查詢請電郵 ${SUPPORT_EMAIL}。`,
  ],
];

const vendorTermsEn = [
  [
    '',
    'Save The Day (savetheday.io) is a wedding planning platform run in Hong Kong (the "platform", "we", "us"). By applying for or using a merchant account, you agree to these terms.',
  ],
  [
    '1. What the platform does',
    'The platform lets couples find wedding merchants, send messages and ask for quotes. Any service contract is directly between you and the couple. We are not a party to it and do not collect service fees for you. We do not promise any number of enquiries, quotes or bookings.',
  ],
  [
    '2. Applying and approval',
    [
      'You must be at least 18 and have authority to act for the merchant you apply for.',
      'The information you give must be true and accurate, and you must update it when it changes.',
      'Every application is reviewed before it becomes public. We may refuse an application or ask for more information.',
      'Keep your login details safe. Tell us at once if you think someone else has used your account.',
    ],
  ],
  [
    '3. Listings added in advance',
    'Public business information about some merchants has already been added to the directory. If you are that merchant, you can claim the listing or ask us to correct or remove it. We will act within 7 working days.',
  ],
  [
    '4. Content you upload',
    [
      'You, or the original rights holder, keep the copyright in your work.',
      'You allow us to store, resize and show your content on the platform, and to use it to present your merchant page. This permission ends when you remove the content or delete your account, although backups take a reasonable time to clear.',
      'You confirm that you have the permissions you need, including from the photographer and from people who can be recognised in the photos.',
      'Do not upload content that infringes rights or is false, misleading, unlawful or offensive.',
    ],
  ],
  [
    '5. Quotes and contact with couples',
    [
      'Prices and what they cover must be clear. Do not hide charges that must be paid.',
      'Use information about couples only to answer that enquiry or provide the agreed service. Do not sell it, pass it on, or use it for other promotion without consent.',
      'Do not send spam, and do not manipulate ratings, views or enquiry numbers.',
    ],
  ],
  [
    '6. Fees',
    [
      'The platform is free at present, and we take no commission on bookings.',
      'When we start charging for plans, you will first get a free Pro trial. It lasts at least 90 days and does not end until you have received at least 3 enquiries from couples. We will email you before it ends.',
      'After the trial, your account moves to the free basic plan. We do not charge you automatically.',
      'A paid plan starts only when you choose to pay, at the price shown to you before payment. It does not renew automatically.',
      'You can ask for a full refund within 7 days of paying.',
      'If we change prices or introduce a commission, we will give at least 30 days’ notice. Periods you have already paid for are not affected.',
    ],
  ],
  [
    '7. Suspension and ending',
    `You can delete your account at any time at ${DELETE_URL}. If you break these terms, give false information or put other users at risk, we may hide content, or suspend or close the account. Unless it is urgent or the law does not allow it, we will explain why and let you respond.`,
  ],
  [
    '8. Service and liability',
    'We run the platform with reasonable care but cannot promise that it will never be interrupted or have errors. Keep your own copies of original files and important messages. As far as the law allows, we are not responsible for disputes between you and couples or for indirect loss of business. Nothing in these terms excludes or limits liability that the law does not allow us to exclude.',
  ],
  [
    '9. Changes to these terms',
    'We will give at least 30 days’ notice of major changes, by email or on the platform. If you do not agree, you can stop using the platform and delete your account before they take effect.',
  ],
  [
    '10. Law and contact',
    `These terms are governed by the law of the Hong Kong Special Administrative Region, and disputes are handled by the Hong Kong courts. If the Chinese and English versions differ, the Chinese version applies. Questions: ${SUPPORT_EMAIL}.`,
  ],
];

const privacyZh = [
  [
    '',
    '本政策說明在香港營運的 Save The Day（下稱「我們」）如何處理新人、賓客、婚禮幫手及商戶的個人資料。我們按照香港《個人資料（私隱）條例》（第 486 章）處理資料。',
  ],
  [
    '1. 我們收集的資料',
    [
      ['帳戶', '姓名或顯示名稱、電郵、登入方式。使用 Google 登入時，會收到 Google 提供的基本個人檔案。'],
      ['新人', '婚禮日期和地點、流程、工作、座位、喜帖、服務要求及付款紀錄。'],
      ['賓客及幫手', '由新人或本人提供的姓名、聯絡方法、出席回覆、座位、簽到時間、禮金或紅包紀錄、飲食需要及上載的相片。'],
      ['商戶', '商戶名稱、聯絡方法、簡介、分類、服務地區、價錢、作品、報價及方案紀錄。'],
      ['訊息', '平台內的查詢和對話，以及你寄給我們的電郵和附件。'],
      ['使用紀錄', '商戶專頁和作品的瀏覽及點擊，連同帳戶編號或瀏覽器的隨機識別碼，以及保障安全所需的技術紀錄。'],
    ],
    '飲食需要可能透露健康狀況。請只提供籌備婚宴所需的資料。',
    '標示為必填的資料如不提供，我們可能無法開立帳戶或提供相關功能。其他資料屬自願提供。',
  ],
  [
    '2. 由新人或公開來源取得的資料',
    '新人輸入賓客或幫手的資料前，應先告知對方。部分商戶的公開業務資料由我們預先加入指南，該商戶可以要求更正或移除，我們會在 7 個工作天內處理。',
  ],
  [
    '3. 資料用途',
    [
      '提供帳戶、婚禮籌備、簽到、相簿、商戶指南、訊息及報價功能',
      '審批商戶申請、處理付款、回覆查詢',
      '發送邀請、驗證、提醒及其他服務通知',
      '向商戶提供不顯示新人身分的統計',
      '防止濫用、保障安全、修正問題，以及遵守法律',
    ],
    '我們不會出售個人資料。除非事先取得你的同意，我們不會使用你的個人資料作直接促銷。',
  ],
  [
    '4. 誰可以看到資料',
    [
      ['公開', '已批准的商戶專頁，包括名稱、價錢、作品。預先加入的專頁亦可能顯示該商戶的業務聯絡方法。'],
      ['商戶', '你傳送的訊息。如你刊登服務要求，商戶會看到當中的稱呼、婚期、地點、預算及內容。'],
      ['婚禮成員', '另一半、獲授權的幫手、獲指派工作的商戶，以及持有專屬連結的賓客，可看到與其角色有關的資料。'],
      ['服務供應商', 'Google Firebase（登入、資料庫、檔案及後台）、Vercel 及 Cloudflare（網站及網絡）、Twilio SendGrid 及 Mailgun（電郵）、goQR.me（把部分連結製成二維碼）。'],
      ['法律要求', '法律規定或需要保障他人安全時。'],
    ],
    '部分供應商會在香港以外處理資料，包括美國。賓客相片儲存在我們自行管理、位於香港的伺服器。',
  ],
  [
    '5. 保留時間',
    [
      '帳戶及婚禮資料會保留至你刪除為止。',
      '賓客相片會喺婚禮日期後 24 個月自動刪除。刪除前 30 日同 7 日，我們會電郵通知新人，並喺 app 內提示，方便下載。新人可以免費延長保存 12 個月一次；購買「永久存檔」的婚禮不會自動刪除。新人自己上載的相片、故事、相簿同音樂不受影響。',
      '你亦可以隨時要求提早刪除賓客相片。刪除帳戶不會自動刪除已上載到相片伺服器的賓客相片，請電郵我們要求刪除。',
      '刪除帳戶後，付款收據、金額審計及付款截圖會為會計和法律需要保留，一般為 7 年。收據不會保留賓客姓名。',
    ],
  ],
  [
    '6. 你的權利',
    `你可以要求查閱或更正你的個人資料，也可以在 ${DELETE_URL} 刪除帳戶。賓客可以聯絡新人，或直接電郵我們。我們可能需要先核實身分，並會在收到查閱或改正要求後 40 日內處理。`,
  ],
  [
    '7. 保安',
    '我們使用加密連線、存取權限及專屬連結保護資料，但沒有任何系統絕對安全。請勿公開轉發賓客或婚禮成員的專屬連結。',
  ],
  [
    '8. 瀏覽器儲存',
    '我們使用瀏覽器儲存空間保持登入、記住語言，以及計算商戶專頁瀏覽次數。你可以在瀏覽器清除，但可能需要重新登入。',
  ],
  [
    '9. 兒童',
    '帳戶供 18 歲或以上人士使用。新人輸入未成年賓客的資料前，應先取得其家長或監護人同意。',
  ],
  [
    '10. 更新及聯絡',
    `如有重大修改，我們會在平台內或以電郵通知。中英文版本如有不一致，以中文版為準。私隱查詢、查閱、更正或刪除要求，請電郵 ${SUPPORT_EMAIL}，註明「私隱事務負責人」收。`,
  ],
];

const privacyEn = [
  [
    '',
    'This policy explains how Save The Day, run in Hong Kong ("we", "us"), handles personal data about couples, guests, wedding helpers and merchants. We handle data under the Hong Kong Personal Data (Privacy) Ordinance (Cap. 486).',
  ],
  [
    '1. What we collect',
    [
      ['Accounts', 'Name or display name, email and sign-in method. If you sign in with Google, we receive the basic profile Google provides.'],
      ['Couples', 'Wedding date and venue, rundown, tasks, seating, invitations, service requests and payment records.'],
      ['Guests and helpers', 'Name, contact details, RSVP, seat, check-in time, gift money or red packet records, dietary needs and uploaded photos, given by the couple or by the person.'],
      ['Merchants', 'Business name, contact details, description, category, service area, prices, portfolio, quotes and plan records.'],
      ['Messages', 'Enquiries and chats on the platform, and emails and attachments you send us.'],
      ['Usage', 'Views and clicks on merchant pages and portfolios, with an account ID or a random browser identifier, and technical records needed for security.'],
    ],
    'Dietary needs can reveal health information. Please give only what is needed to plan the banquet.',
    'If you do not give information marked as required, we may not be able to open an account or provide the feature. Everything else is voluntary.',
  ],
  [
    '2. Data from couples or public sources',
    'Couples should tell guests and helpers before entering their data. We added public business information about some merchants to the directory. Those merchants can ask us to correct or remove it, and we will act within 7 working days.',
  ],
  [
    '3. How we use it',
    [
      'To provide accounts, wedding planning, check-in, photo albums, the merchant directory, messages and quotes',
      'To review merchant applications, handle payments and answer questions',
      'To send invitations, verification, reminders and other service notices',
      'To give merchants statistics that do not show who a couple is',
      'To prevent abuse, keep the service secure, fix problems and follow the law',
    ],
    'We do not sell personal data. We do not use your personal data for direct marketing unless you have agreed first.',
  ],
  [
    '4. Who can see it',
    [
      ['The public', 'Approved merchant pages, including name, prices and portfolio. Listings added in advance may also show that merchant’s business contact details.'],
      ['Merchants', 'Messages you send them. If you post a service request, merchants see the name you use, the wedding date, venue, budget and details in it.'],
      ['People in the wedding', 'Your partner, authorised helpers, merchants given tasks, and guests with a personal link can see data related to their role.'],
      ['Service providers', 'Google Firebase (sign-in, database, files and back end), Vercel and Cloudflare (website and network), Twilio SendGrid and Mailgun (email), and goQR.me (turning some links into QR codes).'],
      ['Legal reasons', 'When the law requires it or someone’s safety needs protecting.'],
    ],
    'Some providers process data outside Hong Kong, including in the United States. Guest photos are stored on a server in Hong Kong that we manage ourselves.',
  ],
  [
    '5. How long we keep it',
    [
      'Account and wedding data is kept until you delete it.',
      'Guest photos are deleted automatically 24 months after the wedding date. We email the couple, and show a notice in the app, 30 days and 7 days before, so they can download them. The couple can extend this once, free, by 12 months. Weddings with the Permanent Archive are not deleted automatically. Photos, stories, albums and music the couple uploaded themselves are not affected.',
      'You can also ask us to delete guest photos earlier at any time. Deleting an account does not automatically delete guest photos already on the photo server. Please email us to have them deleted.',
      'After an account is deleted, payment receipts, amount audit records and payment screenshots are kept for accounting and legal reasons, generally for 7 years. Guest names are not kept in the receipts.',
    ],
  ],
  [
    '6. Your rights',
    `You can ask to see or correct your personal data, and you can delete your account at ${DELETE_URL}. Guests can contact the couple or email us directly. We may need to confirm your identity first, and will deal with access or correction requests within 40 days of receiving them.`,
  ],
  [
    '7. Security',
    'We protect data with encrypted connections, access controls and personal links, but no system is completely secure. Please do not share guests’ or wedding members’ personal links publicly.',
  ],
  [
    '8. Browser storage',
    'We use browser storage to keep you signed in, remember your language and count visits to merchant pages. You can clear it in your browser, but you may need to sign in again.',
  ],
  [
    '9. Children',
    'Accounts are for people aged 18 or over. Couples should get consent from a parent or guardian before entering data about a guest who is a minor.',
  ],
  [
    '10. Updates and contact',
    `We will give notice of major changes on the platform or by email. If the Chinese and English versions differ, the Chinese version applies. For privacy questions, or to see, correct or delete data, email ${SUPPORT_EMAIL}, marked for the Privacy Officer.`,
  ],
];

export const LEGAL_TEXT = {
  'vendor-terms': { zh: vendorTermsZh, en: vendorTermsEn },
  privacy: { zh: privacyZh, en: privacyEn },
};
