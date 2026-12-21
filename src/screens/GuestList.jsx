import { useUiLang } from '../lib/uiLang';
import { useState } from 'react';
import { sanitizeGuestForHelper } from '../lib/helpers';
import { rsvpDeadlineMs, rsvpInvitations } from '../lib/rsvp';
import { GuestMailing, InviteChip, WhatsappDialog } from '../components/GuestMailing';
import { GuestBulkImport } from '../components/GuestBulkImport';
import { downloadGuestsCsv, guestMatches } from '../lib/guestExport';
import { RsvpChip, RsvpDetail, RsvpSummary } from '../components/RsvpSummary';
import {
  Users,
  Search,
  UserPlus,
  Smartphone,
  QrCode,
  ScanLine,
  Mail,
  Pencil,
  ChevronDown,
  ChevronRight,
  MessageCircle,
} from 'lucide-react';

export function GuestList({
  guests,
  userRole,
  helperPerms,
  newGuestForm,
  onNewGuestFormChange,
  onAddGuest,
  familyForm,
  onFamilyFormChange,
  onAddFamily,
  onPreviewAsGuest,
  onShowQr,
  onCheckIn,
  onOpenInvitationEditor,
  onEditGuest,
  rsvpConfig = null,
  onOpenRsvpSettings,
  onImportGuests,
  onUndoImport,
  mailing = null, // { ownerUid, eventId, eventName, onWhatsappOpened }
}) {
  const { t: tx } = useUiLang();
  const [whatsappGuest, setWhatsappGuest] = useState(null);
  const [rsvpFilter, setRsvpFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [addMode, setAddMode] = useState('single'); // 'single' | 'family'
  const [expandedHouseholds, setExpandedHouseholds] = useState(new Set());
  // Rules hide /guestGifts from helpers without canViewGiftAmount.
  // Strip again here so a legacy guest doc cannot leave the amount
  // in component state if a caller forgot to sanitize the list.
  const safeGuests = helperPerms && helperPerms.canViewGiftAmount !== true
    ? guests.map((g) => sanitizeGuestForHelper(g, helperPerms))
    : guests;

  // Hide child rows whose parent is already shown (collapse into household view).
  const childIdsHidden = new Set(
    safeGuests
      .filter((g) => g.householdId && g.householdId !== g.guestId && !g.isHouseholdParent)
      .filter((g) => {
        // Hide only if parent exists in current guest list
        return safeGuests.some((p) => p.guestId === g.householdId && p.isHouseholdParent);
      })
      .map((g) => g.id),
  );
  const deadline = rsvpDeadlineMs(rsvpConfig?.deadlineAt);
  const rsvpOpen = rsvpConfig?.enabled === true && (deadline === null || deadline >= Date.now());
  const onWhatsapp = mailing && userRole === 'owner' ? setWhatsappGuest : undefined;
  const rsvpEntries = rsvpInvitations(safeGuests);
  const rsvpById = new Map(rsvpEntries.map((entry) => [entry.guest.id, entry]));
  const rsvpActive = rsvpConfig?.enabled === true || rsvpEntries.some((entry) => entry.status !== 'pending');
  const rsvpFor = (guest) => (rsvpActive ? rsvpById.get(guest.id) : undefined);
  // A family row shows when the parent or any member matches the search.
  const matchesSearch = (g) => guestMatches(g, searchQuery)
    || (g.isHouseholdParent && safeGuests.some((m) => m.householdId === g.guestId && m.id !== g.id && guestMatches(m, searchQuery)));
  const visibleGuests = safeGuests.filter((g) => !childIdsHidden.has(g.id)
    && (!rsvpActive || rsvpFilter === 'all' || rsvpById.get(g.id)?.status === rsvpFilter)
    && matchesSearch(g));

  const toggleHousehold = (householdId) => {
    setExpandedHouseholds((prev) => {
      const next = new Set(prev);
      if (next.has(householdId)) next.delete(householdId);
      else next.add(householdId);
      return next;
    });
  };

  return (
    <div className="max-w-6xl mx-auto mt-8 animate-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="w-7 h-7 text-indigo-500" /> {tx('嘉賓名單與座位表', 'Guest list and seating')}
          </h2>
          <p className="text-slate-500 text-sm mt-1">{tx('每個嘉賓都有專屬 ID，生成獨立 QR Code 網址。', 'Each guest gets their own ID and QR code link.')}</p>
          {safeGuests.filter((g) => g.source === 'walk-in').length > 0 && (
            <p className="text-sm mt-2 text-slate-600" data-testid="walk-in-count">
              <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-800">{tx('即場', 'Walk-in')}</span>
              {' '}{safeGuests.filter((g) => g.source === 'walk-in').length} {tx('位即場賓客', 'walk-in guests')}
            </p>
          )}
        </div>
        {onOpenInvitationEditor && userRole === 'owner' && (
          <button
            onClick={onOpenInvitationEditor}
            className="px-4 py-2 bg-rose-50 text-rose-700 rounded-xl font-bold hover:bg-rose-100 border border-rose-200 flex items-center gap-2"
          >
            <Mail className="w-4 h-4" /> {tx('電子喜帖', 'E-invitations')}
          </button>
        )}
      </div>

      {guests.length > 0 && (
        <RsvpSummary
          guests={safeGuests}
          config={rsvpConfig}
          filter={rsvpFilter}
          onFilterChange={setRsvpFilter}
          onOpenSettings={userRole === 'owner' ? onOpenRsvpSettings : undefined}
        />
      )}

      {userRole === 'owner' && mailing && guests.length > 0 && (
        <GuestMailing ownerUid={mailing.ownerUid} eventId={mailing.eventId} rsvpOpen={rsvpOpen} />
      )}
      {whatsappGuest && (
        <WhatsappDialog
          guest={whatsappGuest}
          ownerUid={mailing.ownerUid}
          eventId={mailing.eventId}
          eventName={mailing.eventName}
          rsvpOpen={rsvpOpen}
          onOpened={mailing.onWhatsappOpened}
          onClose={() => setWhatsappGuest(null)}
        />
      )}
      {userRole === 'owner' && onImportGuests && (
        <GuestBulkImport guests={guests} onAddMany={onImportGuests} onRemoveMany={onUndoImport} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
            <div className="relative w-full max-w-xs">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder={tx('搜尋姓名、電話或 email', 'Search name, phone or email')}
                aria-label={tx('搜尋嘉賓', 'Search guests')}
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:border-indigo-500"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            {userRole === 'owner' && guests.length > 0 && (
              <button
                type="button"
                onClick={() => downloadGuestsCsv(safeGuests, mailing?.eventName)}
                className="ml-3 shrink-0 px-3 py-2 text-sm font-bold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                title={tx('下載 CSV（Excel／Google Sheets 開得），唔包人情金額', 'Download CSV (opens in Excel / Google Sheets); gift amounts not included')}
              >
                {tx('匯出名單', 'Export list')}
              </button>
            )}
          </div>
          {/* Mobile: card stack — one guest per card, all actions visible inline.
              Desktop: keep the original table layout for power users who want
              density. Both render the same data; only the markup differs. */}
          <div className="md:hidden divide-y divide-slate-100">
            {visibleGuests
              .map((guest) => (
                <GuestCard
                  key={guest.id}
                  guest={guest}
                  rsvp={rsvpFor(guest)}
                  allGuests={safeGuests}
                  userRole={userRole}
                  helperPerms={helperPerms}
                  onPreviewAsGuest={onPreviewAsGuest}
                  onShowQr={onShowQr}
                  onCheckIn={onCheckIn}
                  onEditGuest={onEditGuest}
                  onWhatsapp={onWhatsapp}
                  isExpanded={expandedHouseholds.has(guest.householdId || guest.guestId)}
                  onToggleExpand={() => toggleHousehold(guest.householdId || guest.guestId)}
                />
              ))}
            {guests.length === 0 && (
              <div className="text-center py-10 text-slate-400">{tx('尚未加入任何嘉賓', 'No guests yet')}</div>
            )}
            {guests.length > 0 && visibleGuests.length === 0 && (
              <div className="text-center py-10 text-slate-600">{searchQuery.trim() ? tx('搵唔到符合嘅嘉賓', 'No matching guests') : tx('冇符合呢個回覆狀態嘅嘉賓', 'No guests with this RSVP status')}</div>
            )}
          </div>

          {/* Desktop: full table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-4">{tx('姓名 (專屬 ID)', 'Name (guest ID)')}</th>
                  <th className="p-4">{tx('群組', 'Group')}</th>
                  <th className="p-4">{tx('座位', 'Seat')}</th>
                  <th className="p-4 text-center">{tx('狀態 / 人情', 'Status / gift')}</th>
                  <th className="p-4 text-right">{tx('操作', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleGuests
                  .map((guest) => (
                    <GuestTableFragment
                      key={guest.id}
                      guest={guest}
                      rsvp={rsvpFor(guest)}
                      allGuests={safeGuests}
                      userRole={userRole}
                      helperPerms={helperPerms}
                      onPreviewAsGuest={onPreviewAsGuest}
                      onShowQr={onShowQr}
                      onCheckIn={onCheckIn}
                      onEditGuest={onEditGuest}
                  onWhatsapp={onWhatsapp}
                      isExpanded={expandedHouseholds.has(guest.householdId || guest.guestId)}
                      onToggleExpand={() => toggleHousehold(guest.householdId || guest.guestId)}
                    />
                  ))}
              </tbody>
            </table>
            {guests.length === 0 && (
              <div className="text-center py-10 text-slate-400">{tx('尚未加入任何嘉賓', 'No guests yet')}</div>
            )}
            {guests.length > 0 && visibleGuests.length === 0 && (
              <div className="text-center py-10 text-slate-600">{searchQuery.trim() ? tx('搵唔到符合嘅嘉賓', 'No matching guests') : tx('冇符合呢個回覆狀態嘅嘉賓', 'No guests with this RSVP status')}</div>
            )}
          </div>
        </div>

        {userRole === 'owner' && (
          <div className="lg:col-span-4">
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 sticky top-28">
              {/* Mode toggle */}
              <div className="flex gap-1 bg-slate-100 rounded-xl p-1 mb-4">
                <button
                  type="button"
                  onClick={() => setAddMode('single')}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors ${
                    addMode === 'single' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  👤 {tx('單人', 'Single')}
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('family')}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors ${
                    addMode === 'family' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  👨‍👩‍👧 {tx('家庭', 'Family')}
                </button>
              </div>

              {addMode === 'single' ? (
                <>
                  <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                    <UserPlus className="w-5 h-5 text-indigo-500" /> {tx('新增嘉賓', 'Add guest')}
                  </h3>
                  <form onSubmit={onAddGuest} className="space-y-4">
                    <input
                      type="text"
                      required
                      placeholder={tx('姓名', 'Name')}
                      className="w-full p-2.5 rounded-lg border border-slate-300 outline-none"
                      value={newGuestForm.name}
                      onChange={(e) => onNewGuestFormChange({ ...newGuestForm, name: e.target.value })}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                      <label htmlFor="new-guest-group" className="block text-xs font-bold text-slate-600 mb-1">{tx('組別', 'Group')}</label>
                      <select
                        id="new-guest-group"
                        className="w-full p-2.5 rounded-lg border border-slate-300 outline-none bg-white"
                        value={newGuestForm.group}
                        onChange={(e) => onNewGuestFormChange({ ...newGuestForm, group: e.target.value })}
                      >
                        <option value="男家親戚">{tx('男家親戚', "Groom's family")}</option>
                        <option value="女家親戚">{tx('女家親戚', "Bride's family")}</option>
                        <option value="男家朋友">{tx('男家朋友', "Groom's friends")}</option>
                        <option value="女家朋友">{tx('女家朋友', "Bride's friends")}</option>
                        <option value="同事">{tx('同事', "Colleagues")}</option>
                        <option>VIP</option>
                        <option value="其他">{tx('其他', "Other")}</option>
                      </select>
                      </div>
                      <div>
                      <label htmlFor="new-guest-count" className="block text-xs font-bold text-slate-600 mb-1">{tx('人數', 'Party size')}</label>
                      <select
                        id="new-guest-count"
                        className="w-full p-2.5 rounded-lg border border-slate-300 outline-none bg-white"
                        value={newGuestForm.headCount}
                        onChange={(e) =>
                          onNewGuestFormChange({
                            ...newGuestForm,
                            headCount: parseInt(e.target.value, 10) || 1,
                          })
                        }
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} {tx('位', n === 1 ? 'person' : 'people')}
                          </option>
                        ))}
                      </select>
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder={tx('分配座位 (例如: Table 1)', 'Seat (e.g. Table 1)')}
                      className="w-full p-2.5 rounded-lg border border-slate-300 outline-none"
                      value={newGuestForm.tableNumber}
                      onChange={(e) =>
                        onNewGuestFormChange({ ...newGuestForm, tableNumber: e.target.value })
                      }
                    />
                    <button
                      type="submit"
                      className="w-full bg-slate-900 text-white font-bold py-3 rounded-xl hover:bg-slate-800"
                    >
                      {tx('新增', 'Add')}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <h3 className="text-lg font-bold text-slate-800 mb-1 flex items-center gap-2">
                    👨‍👩‍👧 {tx('新增家庭', 'Add family')}
                  </h3>
                  <p className="text-xs text-slate-500 mb-4">{tx('一次過加晒成家人，一張喜帖，個別 QR Code。', 'Add a whole family at once: one invitation, a QR code each.')}</p>
                  <form onSubmit={onAddFamily} className="space-y-4">
                    <input
                      type="text"
                      required
                      placeholder={tx('家庭名稱 (例：陳家)', 'Family name (e.g. the Chans)')}
                      className="w-full p-2.5 rounded-lg border border-slate-300 outline-none"
                      value={familyForm.name}
                      onChange={(e) => onFamilyFormChange({ ...familyForm, name: e.target.value })}
                    />
                    <input
                      type="email"
                      placeholder={tx('聯絡人 Email (用嚟寄喜帖)', 'Contact email (for the invitation)')}
                      className="w-full p-2.5 rounded-lg border border-slate-300 outline-none"
                      value={familyForm.email}
                      onChange={(e) => onFamilyFormChange({ ...familyForm, email: e.target.value })}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                      <label htmlFor="new-family-group" className="block text-xs font-bold text-slate-600 mb-1">{tx('組別', 'Group')}</label>
                      <select
                        id="new-family-group"
                        className="w-full p-2.5 rounded-lg border border-slate-300 outline-none bg-white"
                        value={familyForm.group}
                        onChange={(e) => onFamilyFormChange({ ...familyForm, group: e.target.value })}
                      >
                        <option value="男家親戚">{tx('男家親戚', "Groom's family")}</option>
                        <option value="女家親戚">{tx('女家親戚', "Bride's family")}</option>
                        <option value="男家朋友">{tx('男家朋友', "Groom's friends")}</option>
                        <option value="女家朋友">{tx('女家朋友', "Bride's friends")}</option>
                        <option value="同事">{tx('同事', "Colleagues")}</option>
                        <option>VIP</option>
                        <option value="其他">{tx('其他', "Other")}</option>
                      </select>
                      </div>
                      <input
                        type="text"
                        placeholder={tx('座位 (選填)', 'Seat (optional)')}
                        className="w-full p-2.5 rounded-lg border border-slate-300 outline-none self-end"
                        value={familyForm.tableNumber}
                        onChange={(e) => onFamilyFormChange({ ...familyForm, tableNumber: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-2">
                        {tx('家庭成員（每人獨立 QR Code）', 'Family members (a QR code each)')}
                      </label>
                      <div className="space-y-2">
                        {familyForm.members.map((m, i) => (
                          <div key={i} className="flex gap-2">
                            <input
                              type="text"
                              placeholder={tx(`成員 ${i + 1} 姓名`, `Member ${i + 1} name`)}
                              className="flex-1 p-2 rounded-lg border border-slate-300 outline-none text-sm"
                              value={m}
                              onChange={(e) => {
                                const next = [...familyForm.members];
                                next[i] = e.target.value;
                                onFamilyFormChange({ ...familyForm, members: next });
                              }}
                            />
                            {familyForm.members.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = familyForm.members.filter((_, j) => j !== i);
                                  onFamilyFormChange({ ...familyForm, members: next });
                                }}
                                className="px-2 text-slate-400 hover:text-red-500"
                                title={tx('移除成員', 'Remove member')}
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            onFamilyFormChange({
                              ...familyForm,
                              members: [...familyForm.members, ''],
                            })
                          }
                          className="w-full py-2 border-2 border-dashed border-slate-300 rounded-lg text-slate-500 text-xs font-bold hover:border-indigo-400 hover:text-indigo-600"
                        >
                          ➕ {tx('加多一位成員', 'Add another member')}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full bg-rose-600 text-white font-bold py-3 rounded-xl hover:bg-rose-700"
                    >
                      {tx('新增家庭', 'Add family')}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function GuestRow({ guest, rsvp, userRole, helperPerms, onPreviewAsGuest, onShowQr, onCheckIn, onEditGuest, onWhatsapp }) {
  const { t: tx } = useUiLang();
  // canViewGiftAmount gates the actual dollar amount, but helpers always see
  // whether the gift was given (the hasGifted flag). This matches the owner's
  // intent: helpers should know "did this guest pay?" without seeing how much.
  const canSeeGiftAmount = !helperPerms || helperPerms.canViewGiftAmount;
  const showGift = guest.hasGifted && (canSeeGiftAmount || !helperPerms);
  return (
    <tr className="hover:bg-slate-50/50">
      <td className="p-4">
        <div className="font-bold text-slate-800">
          {guest.name}
          {guest.source === 'walk-in' && (
            <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">{tx('即場', 'Walk-in')}</span>
          )}
        </div>
        <div className="text-[10px] text-slate-400 font-mono">ID: {guest.guestId}</div>
        {rsvp && <RsvpDetail guest={guest} />}
      </td>
      <td className="p-4">
        <span className="bg-slate-100 text-slate-600 text-xs px-2 py-1 rounded-md">
          {guest.group}
        </span>
      </td>
      <td className="p-4 font-bold text-slate-700">{guest.tableNumber}</td>
      <td className="p-4 text-center">
        <div className="flex flex-col items-center gap-1">
          {rsvp && <RsvpChip entry={rsvp} />}
          {onWhatsapp && <InviteChip guest={guest} />}
          {guest.hasAttended ? (
            <span className="text-green-600 font-bold text-[10px] bg-green-50 px-2 py-0.5 rounded border border-green-200">
              {tx('已報到', 'Checked in')}
            </span>
          ) : (
            <span className="text-slate-400 text-[10px]">{tx('未到', 'Not arrived')}</span>
          )}
          {/* Helper without canViewGiftAmount: see "已付款" pill, no amount. */}
          {guest.hasGifted && helperPerms && !canSeeGiftAmount && (
            <span className="text-rose-600 font-bold text-[10px] bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
              🧧 {tx('已付款', 'Paid')}
            </span>
          )}
          {showGift && (
            <span className="text-rose-600 font-bold text-[10px] bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
              🧧 ${guest.giftAmount}
            </span>
          )}
        </div>
      </td>
      <td className="p-4 text-right">
        {userRole === 'owner' ? (
          <div className="flex justify-end gap-2">
            <button
              onClick={() => onEditGuest?.(guest)}
              className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
              title={tx('編輯嘉賓資料', 'Edit guest')}
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              onClick={() => onPreviewAsGuest(guest)}
              className="p-2 text-rose-500 bg-rose-50 hover:bg-rose-100 rounded-lg"
              title={tx('預覽賓客手機版面', 'Preview guest phone view')}
            >
              <Smartphone className="w-4 h-4" />
            </button>
            {onWhatsapp && <WhatsappButton guest={guest} onClick={onWhatsapp} />}
            <button
              onClick={() => onShowQr(guest)}
              className="p-2 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
              title={tx('打開 QR Code 連結', 'Open QR code link')}
            >
              <QrCode className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => onCheckIn(guest)}
            disabled={guest.hasAttended}
            className={`text-xs font-bold px-3 py-1.5 rounded-lg border flex items-center justify-end gap-1 ml-auto ${
              guest.hasAttended
                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                : 'bg-indigo-600 text-white border-indigo-700 hover:bg-indigo-700'
            }`}
          >
            <ScanLine className="w-3 h-3" /> {tx('掃描報到', 'Scan check-in')}
          </button>
        )}
      </td>
    </tr>
  );
}

/**
 * GuestTableFragment — renders one or more <tr> depending on whether the guest
 * is a household parent.
 *
 * - Single-person guest (no householdId OR no parent in list):
 *   renders one GuestRow.
 * - Household parent (isHouseholdParent === true): renders the parent row with
 *   a chevron expand button + member count, plus child rows when expanded.
 */
function GuestTableFragment({
  guest,
  rsvp,
  allGuests,
  userRole,
  helperPerms,
  onPreviewAsGuest,
  onShowQr,
  onCheckIn,
  onEditGuest,
  onWhatsapp,
  isExpanded,
  onToggleExpand,
}) {
  const { t: tx } = useUiLang();
  const isParent = Boolean(guest.isHouseholdParent);
  const members = isParent
    ? allGuests.filter((g) => g.householdId === guest.guestId && g.id !== guest.id)
    : [];
  const totalPeople = members.length + 1;

  if (!isParent) {
    return (
      <GuestRow
        guest={guest}
        rsvp={rsvp}
        userRole={userRole}
        helperPerms={helperPerms}
        onPreviewAsGuest={onPreviewAsGuest}
        onShowQr={onShowQr}
        onCheckIn={onCheckIn}
        onEditGuest={onEditGuest}
                  onWhatsapp={onWhatsapp}
      />
    );
  }

  return (
    <>
      <tr className="bg-rose-50/30 hover:bg-rose-50/60">
        <td className="p-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleExpand}
              className="text-slate-400 hover:text-slate-700 p-0.5"
              aria-label={isExpanded ? tx('收埋成員', 'Hide members') : tx('展開成員', 'Show members')}
            >
              {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            <div>
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <span>👨‍👩‍👧</span> {guest.name}
                <span className="text-xs bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded font-bold">
                  {totalPeople}{tx('人', ' ppl')}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono">ID: {guest.guestId}</div>
              {rsvp && <RsvpDetail guest={guest} />}
            </div>
          </div>
        </td>
        <td className="p-4">
          <span className="bg-slate-100 text-slate-600 text-xs px-2 py-1 rounded-md">
            {guest.group}
          </span>
        </td>
        <td className="p-4 font-bold text-slate-700">{guest.tableNumber || tx('未分配', 'Unassigned')}</td>
        <td className="p-4 text-center">
          <div className="flex flex-col items-center gap-1">
            {rsvp && <RsvpChip entry={rsvp} />}
            {onWhatsapp && <InviteChip guest={guest} />}
            <HouseholdStatus guest={guest} members={members} helperPerms={helperPerms} />
          </div>
        </td>
        <td className="p-4 text-right">
          <div className="flex justify-end gap-2">
            <button
              onClick={() => onEditGuest?.(guest)}
              className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
              title={tx('編輯家庭資料', 'Edit family')}
            >
              <Pencil className="w-4 h-4" />
            </button>
            {onWhatsapp && <WhatsappButton guest={guest} onClick={onWhatsapp} />}
            <button
              onClick={() => onShowQr(guest)}
              className="p-2 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
              title={tx('打開家庭 QR Code', 'Open family QR code')}
            >
              <QrCode className="w-4 h-4" />
            </button>
          </div>
        </td>
      </tr>

      {isExpanded && members.map((m) => (
        <tr key={m.id} className="bg-slate-50/50 hover:bg-slate-50">
          <td className="p-4 pl-12">
            <div>
              <div className="text-slate-700 text-sm flex items-center gap-1">
                <span className="text-slate-300">↳</span> {m.name}
              </div>
              <div className="text-[10px] text-slate-400 font-mono">ID: {m.guestId}</div>
            </div>
          </td>
          <td className="p-4 text-xs text-slate-400">{tx('家庭成員', 'Family member')}</td>
          <td className="p-4 text-xs text-slate-500">{m.tableNumber || '—'}</td>
          <td className="p-4 text-center">
            <span className={`text-[10px] ${m.hasAttended ? 'text-green-600 font-bold' : 'text-slate-400'}`}>
              {m.hasAttended ? tx('已報到', 'Checked in') : tx('未到', 'Not arrived')}
            </span>
          </td>
          <td className="p-4 text-right">
            <div className="flex justify-end gap-1">
              <button
                onClick={() => onEditGuest?.(m)}
                className="p-1.5 text-slate-500 bg-white hover:bg-slate-100 rounded border border-slate-200"
                title={tx('編輯成員', 'Edit member')}
              >
                <Pencil className="w-3 h-3" />
              </button>
              {onWhatsapp && <WhatsappButton guest={m} onClick={onWhatsapp} />}
              <button
                onClick={() => onShowQr(m)}
                className="p-1.5 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded border border-indigo-200"
                title={tx('成員 QR Code', 'Member QR code')}
              >
                <QrCode className="w-3 h-3" />
              </button>
            </div>
          </td>
        </tr>
      ))}
    </>
  );
}

/**
 * Household-level status: show attendance progress + family gift */
function HouseholdStatus({ guest, members, helperPerms }) {
  const { t: tx } = useUiLang();
  const canSeeGiftAmount = !helperPerms || helperPerms.canViewGiftAmount;
  const totalAttendees = members.length + 1;
  const attendedCount =
    (guest.hasAttended ? 1 : 0) +
    members.filter((m) => m.hasAttended).length;
  const allAttended = attendedCount === totalAttendees;
  const showGift = guest.hasGifted && canSeeGiftAmount;

  return (
    <div className="flex flex-col items-center gap-1">
      <span className={`text-[10px] px-2 py-0.5 rounded border font-bold ${
        allAttended
          ? 'bg-green-50 text-green-600 border-green-200'
          : attendedCount > 0
            ? 'bg-amber-50 text-amber-700 border-amber-200'
            : 'bg-slate-50 text-slate-400 border-slate-200'
      }`}>
        {attendedCount}/{totalAttendees} {tx('已到', 'arrived')}
      </span>
      {showGift && (
        <span className="text-rose-600 font-bold text-[10px] bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
          🧧 ${guest.giftAmount}
        </span>
      )}
    </div>
  );
}

/**
 * GuestCard — mobile-friendly layout for the GuestList.
 *
 * 2026-07-23 — The original table layout forces 5 columns side-by-side, which
 * overflows on mobile and pushes the QR code button (the rightmost column)
 * off-screen. This card layout shows one guest per card with all metadata
 * inline and all action buttons visible without horizontal scrolling.
 *
 * Mirrors GuestTableFragment semantics:
 *   - Household parent: chevron + member count + (expanded) child list
 *   - Single guest: single card with action buttons
 *
 * Desktop (md+) hides this and shows the original table instead.
 */
function GuestCard({
  guest,
  rsvp,
  allGuests,
  userRole,
  helperPerms,
  onPreviewAsGuest,
  onShowQr,
  onCheckIn,
  onEditGuest,
  onWhatsapp,
  isExpanded,
  onToggleExpand,
}) {
  const { t: tx } = useUiLang();
  const isParent = Boolean(guest.isHouseholdParent);
  const members = isParent
    ? allGuests.filter((g) => g.householdId === guest.guestId && g.id !== guest.id)
    : [];
  const totalPeople = members.length + 1;

  if (isParent) {
    return (
      <div className="p-4 hover:bg-rose-50/30">
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={onToggleExpand}
            className="mt-0.5 text-slate-400 hover:text-slate-700 p-0.5 flex-shrink-0"
            aria-label={isExpanded ? tx('收埋成員', 'Hide members') : tx('展開成員', 'Show members')}
          >
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                  <span>👨‍👩‍👧</span>
                  <span>{guest.name}</span>
                  <span className="text-xs bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded font-bold">
                    {totalPeople}{tx('人', ' ppl')}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono mt-0.5">ID: {guest.guestId}</div>
              </div>
              {/* Action buttons — visible without scrolling */}
              <div className="flex gap-1.5 flex-shrink-0">
                <button
                  onClick={() => onEditGuest?.(guest)}
                  className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  title={tx('編輯家庭資料', 'Edit family')}
                  aria-label={tx('編輯家庭', 'Edit family')}
                >
                  <Pencil className="w-4 h-4" />
                </button>
                {onWhatsapp && <WhatsappButton guest={guest} onClick={onWhatsapp} />}
                <button
                  onClick={() => onShowQr(guest)}
                  className="p-2 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
                  title={tx('打開家庭 QR Code', 'Open family QR code')}
                  aria-label="QR Code"
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>
            </div>
            {/* Metadata row — group · table · status */}
            <div className="mt-2 flex items-center gap-2 text-xs flex-wrap">
              <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">
                {guest.group}
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-bold text-slate-700">{guest.tableNumber || tx('未分配', 'Unassigned')}</span>
              <span className="text-slate-300">·</span>
              <HouseholdStatus guest={guest} members={members} helperPerms={helperPerms} />
              {rsvp && <RsvpChip entry={rsvp} />}
              {onWhatsapp && <InviteChip guest={guest} />}
            </div>
            {rsvp && <RsvpDetail guest={guest} />}
          </div>
        </div>
        {isExpanded && (
          <div className="mt-3 ml-6 space-y-2">
            {members.map((m) => (
              <SingleGuestInline key={m.id} guest={m} helperPerms={helperPerms} />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 hover:bg-slate-50/50">
      <SingleGuestInline
        guest={guest}
        rsvp={rsvp}
        helperPerms={helperPerms}
        userRole={userRole}
        onPreviewAsGuest={onPreviewAsGuest}
        onShowQr={onShowQr}
        onCheckIn={onCheckIn}
        onEditGuest={onEditGuest}
                  onWhatsapp={onWhatsapp}
      />
    </div>
  );
}

/**
 * SingleGuestInline — one row inside a card (used for both the single-guest
 * card and the expanded household members).
 */
function SingleGuestInline({
  guest,
  rsvp,
  helperPerms,
  userRole,
  onPreviewAsGuest,
  onShowQr,
  onCheckIn,
  onEditGuest,
  onWhatsapp,
  compact,
}) {
  const { t: tx } = useUiLang();
  const canSeeGiftAmount = !helperPerms || helperPerms.canViewGiftAmount;
  const showGift = guest.hasGifted && (canSeeGiftAmount || !helperPerms);

  return (
    <div className="flex items-start gap-2">
      <div className="flex-1 min-w-0">
        <div className={compact ? 'text-slate-700 text-sm' : 'font-bold text-slate-800'}>
          {guest.name}
        </div>
        <div className="text-[10px] text-slate-400 font-mono mt-0.5">ID: {guest.guestId}</div>
        {!compact && (
          <div className="mt-2 flex items-center gap-2 text-xs flex-wrap">
            <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">
              {guest.group}
            </span>
            <span className="text-slate-300">·</span>
            <span className="font-bold text-slate-700">{guest.tableNumber || tx('未分配', 'Unassigned')}</span>
            <span className="text-slate-300">·</span>
            {guest.hasAttended ? (
              <span className="text-green-600 font-bold text-[10px] bg-green-50 px-2 py-0.5 rounded border border-green-200">
                {tx('已報到', 'Checked in')}
              </span>
            ) : (
              <span className="text-slate-400 text-[10px]">{tx('未到', 'Not arrived')}</span>
            )}
            {guest.hasGifted && helperPerms && !canSeeGiftAmount && (
              <span className="text-rose-600 font-bold text-[10px] bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                🧧 {tx('已付款', 'Paid')}
              </span>
            )}
            {showGift && (
              <span className="text-rose-600 font-bold text-[10px] bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                🧧 ${guest.giftAmount}
              </span>
            )}
            {rsvp && <RsvpChip entry={rsvp} />}
            {onWhatsapp && <InviteChip guest={guest} />}
          </div>
        )}
        {rsvp && <RsvpDetail guest={guest} />}
      </div>
      {/* Action buttons — visible without scrolling */}
      {userRole === 'owner' && (
        <div className="flex gap-1.5 flex-shrink-0">
          <button
            onClick={() => onEditGuest?.(guest)}
            className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
            title={tx('編輯嘉賓資料', 'Edit guest')}
            aria-label={tx('編輯', 'Edit')}
          >
            <Pencil className={compact ? 'w-3 h-3' : 'w-4 h-4'} />
          </button>
          {!compact && (
            <button
              onClick={() => onPreviewAsGuest(guest)}
              className="p-2 text-rose-500 bg-rose-50 hover:bg-rose-100 rounded-lg"
              title={tx('預覽賓客手機版面', 'Preview guest phone view')}
              aria-label={tx('預覽', 'Preview')}
            >
              <Smartphone className="w-4 h-4" />
            </button>
          )}
          {onWhatsapp && <WhatsappButton guest={guest} onClick={onWhatsapp} />}
          <button
            onClick={() => onShowQr(guest)}
            className="p-2 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
            title={tx('打開 QR Code 連結', 'Open QR code link')}
            aria-label="QR Code"
          >
            <QrCode className={compact ? 'w-3 h-3' : 'w-4 h-4'} />
          </button>
        </div>
      )}
      {userRole !== 'owner' && (
        <button
          onClick={() => onCheckIn(guest)}
          disabled={guest.hasAttended}
          className={`text-xs font-bold px-3 py-1.5 rounded-lg border flex items-center gap-1 flex-shrink-0 ${
            guest.hasAttended
              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
              : 'bg-indigo-600 text-white border-indigo-700 hover:bg-indigo-700'
          }`}
        >
          <ScanLine className={compact ? 'w-3 h-3' : 'w-3 h-3'} />
          {guest.hasAttended ? tx('已到', 'Arrived') : tx('掃描報到', 'Scan check-in')}
        </button>
      )}
    </div>
  );
}

function WhatsappButton({ guest, onClick }) {
  const { t: tx } = useUiLang();
  return (
    <button
      type="button"
      onClick={() => onClick(guest)}
      className="p-2 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
      title={tx('用 WhatsApp 發送喜帖', 'Send invitation on WhatsApp')}
      aria-label={tx(`用 WhatsApp 發送喜帖畀 ${guest.name}`, `Send invitation to ${guest.name} on WhatsApp`)}
    >
      <MessageCircle className="w-4 h-4" />
    </button>
  );
}
