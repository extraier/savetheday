import { useState } from 'react';
import {
  assigneeStatus,
  dedupeHelpers,
  helperLabel,
  helperNoTasksHint,
  helperToAssignee,
  isOwnerId,
  nameOnlyAssignee,
  ownerAssignees,
  resolveTypedName,
  samePerson,
} from '../lib/rundownPure';

/**
 * Assignee picker for 大日流程 and 物資. Stores
 * `assignedHelpers: [{ id, name, uid, task? }]`; uid is empty until the
 * person has an account.
 *
 *   ownerNames — the couple, offered as 新人自己
 *   helpers    — invited 兄弟姊妹 (active or pending)
 *   people     — name-only people and roles (see collectNameOnlyPeople)
 *   withTasks  — show a 「做咩」 field per assignee (rundown only)
 *
 * Typing a name that already belongs to someone picks that person
 * instead of making a second record.
 */
export function HelperPicker({
  helpers = [],
  ownerNames,
  people = [],
  value = [],
  onChange,
  withTasks = false,
}) {
  const [showCustom, setShowCustom] = useState(false);
  const [typed, setTyped] = useState('');

  const isPicked = (p) => value.some((v) => samePerson(v, p));
  const add = (p) => {
    if (!isPicked(p)) onChange([...value, p]);
  };
  const remove = (id) => onChange(value.filter((x) => x.id !== id));
  const setTask = (id, task) =>
    onChange(value.map((x) => (x.id === id ? { ...x, task } : x)));

  const owners = ownerAssignees(ownerNames);
  const invited = dedupeHelpers(helpers);
  const freeHelpers = invited.filter((h) => !isPicked(helperToAssignee(h)));
  const freePeople = people.filter((p) => !isPicked(p));

  const addTyped = () => {
    if (!typed.trim()) return;
    add(resolveTypedName(typed, helpers, ownerNames));
    setTyped('');
  };

  return (
    <div>
      <label className="text-xs font-bold text-slate-600 mb-1 block">
        兄弟姊妹 / 負責人
      </label>
      <div className="flex flex-wrap gap-1.5 mb-1.5">
        {value.map((h) => (
          <span
            key={h.id}
            title={assigneeStatus(h, helpers)}
            className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full border ${
              isOwnerId(h.id)
                ? 'bg-rose-100 text-rose-700 border-rose-200'
                : 'bg-indigo-100 text-indigo-700 border-indigo-200'
            }`}
          >
            <span>{h.name || h.id}</span>
            <button
              type="button"
              onClick={() => remove(h.id)}
              className="leading-none opacity-70 hover:opacity-100"
              aria-label={`移除 ${h.name || ''}`}
            >
              ✕
            </button>
          </span>
        ))}
        {value.length === 0 && (
          <span className="text-xs text-slate-400">未分配</span>
        )}
      </div>
      {owners.length > 0 && (
        <select
          aria-label="加入新人"
          value=""
          onChange={(e) => {
            const owner = owners.find((x) => x.id === e.target.value);
            if (owner) add(owner);
          }}
          className="w-full p-2 rounded-lg border border-rose-200 text-xs bg-rose-50/40 mb-1.5"
        >
          <option value="">+ 新人自己...</option>
          {owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.id === 'owner-boy' ? '🤵' : '👰'} {o.name}
            </option>
          ))}
        </select>
      )}
      <select
        aria-label="加入負責人"
        value=""
        onChange={(e) => {
          const v = e.target.value;
          const h = invited.find((x) => `h:${x.id}` === v);
          const p = people.find((x) => `p:${x.id}` === v);
          if (h) add(helperToAssignee(h));
          else if (p) add(nameOnlyAssignee(p.name));
        }}
        className="w-full p-2 rounded-lg border border-slate-300 text-xs bg-white"
      >
        <option value="">+ 加入負責人 / 角色...</option>
        {invited.length > 0 && (
          <optgroup label="已邀請嘅兄弟姊妹">
            {freeHelpers.length === 0 && (
              <option value="" disabled>
                已邀請嘅全部已經揀咗
              </option>
            )}
            {freeHelpers.map((h) => (
              <option key={h.id} value={`h:${h.id}`}>
                {helperLabel(h)}
                {h.status !== 'active' ? '  (待接受)' : ''}
                {helperNoTasksHint(h)}
              </option>
            ))}
          </optgroup>
        )}
        {freePeople.length > 0 && (
          <optgroup label="角色 / 其他人 (唔使邀請)">
            {freePeople.map((p) => (
              <option key={p.id} value={`p:${p.id}`}>
                {p.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {showCustom ? (
        <div className="mt-1.5 flex gap-1">
          <input
            type="text"
            autoFocus
            aria-label="自行輸入名"
            placeholder="自行輸入名 (例: 表姊 KC)"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              // Enter while a Chinese input method is composing picks a
              // candidate; it must not submit a half-typed name.
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              e.preventDefault();
              addTyped();
            }}
            className="flex-1 min-w-0 p-2 rounded-lg border border-slate-300 text-xs"
          />
          <button
            type="button"
            onClick={addTyped}
            disabled={!typed.trim()}
            className="px-3 text-xs font-bold rounded-lg bg-indigo-600 text-white disabled:bg-slate-300"
          >
            加入
          </button>
          <button
            type="button"
            onClick={() => {
              setTyped('');
              setShowCustom(false);
            }}
            className="px-2 text-xs text-slate-400 hover:text-slate-700"
            aria-label="取消自訂"
          >
            ✕
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowCustom(true)}
          className="mt-1 text-[10px] text-slate-500 hover:text-indigo-600 underline"
        >
          + 自行輸入名 (儲存後下次可以直接揀)
        </button>
      )}
      {withTasks && value.length > 0 && (
        <div className="mt-2 space-y-1.5">
          <p className="text-[11px] text-slate-500">各人做咩（可選）</p>
          {value.map((h) => (
            <label key={h.id} className="flex items-center gap-2 text-xs">
              <span className="w-20 truncate font-bold text-slate-600">{h.name}</span>
              <input
                type="text"
                value={h.task || ''}
                onChange={(e) => setTask(h.id, e.target.value)}
                placeholder="例: 遞戒指"
                className="flex-1 min-w-0 p-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
