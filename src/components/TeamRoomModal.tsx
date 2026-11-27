import React, { useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  Copy,
  Download,
  Link2,
  LogOut,
  Moon,
  Sun,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type { ActiveUser, DepartmentListKey, UserRole } from '../types/orders';
import { DEPARTMENT_LISTS } from '../types/orders';
import { getDepartmentLabel, getRoleLabel, normalizeRoomCode } from '../utils/orderLogic';

interface TeamRoomModalProps {
  open: boolean;
  onClose: () => void;
  myClientId: string;
  roomCode: string;
  accountRole: UserRole;
  activeDepartment: DepartmentListKey;
  allowedLists: DepartmentListKey[];
  isAdmin?: boolean;
  userName: string;
  userEmail: string;
  activeUsers: ActiveUser[];
  isDark?: boolean;
  onToggleDark?: () => void;
  isInstalled?: boolean;
  onOpenInstall?: () => void;
  onOpenReadme?: () => void;
  nextNotificationLabel?: string;
  notificationPermission?: NotificationPermission | 'unsupported';
  onRequestNotificationPermission?: () => void;
  onChangeRoom: (code: string) => void;
  onChangeDepartment: (dept: DepartmentListKey) => void;
  onChangeName: (name: string) => void;
  onKickUser: (targetClientId: string) => void;
  onLogout: () => void;
}

export const TeamRoomModal: React.FC<TeamRoomModalProps> = ({
  open,
  onClose,
  myClientId,
  roomCode,
  accountRole,
  activeDepartment,
  allowedLists,
  isAdmin = false,
  userName,
  userEmail,
  activeUsers,
  isDark = false,
  onToggleDark,
  isInstalled = false,
  onOpenInstall,
  onOpenReadme,
  nextNotificationLabel,
  notificationPermission,
  onRequestNotificationPermission,
  onChangeRoom,
  onChangeDepartment,
  onChangeName,
  onKickUser,
  onLogout,
}) => {
  const [draftDepartment, setDraftDepartment] = useState<DepartmentListKey>(activeDepartment);
  const [draftName, setDraftName] = useState(userName);
  const [draftRoom, setDraftRoom] = useState(roomCode);
  const [linkCopied, setLinkCopied] = useState(false);

  if (!open) return null;

  const isAccountAdmin = isAdmin || accountRole === 'admin';
  const selectableLists = DEPARTMENT_LISTS.filter(
    (d) => isAccountAdmin || allowedLists.includes(d.id)
  );
  const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (draftName.trim()) {
      onChangeName(draftName.trim());
    }
    if (draftDepartment !== activeDepartment) {
      onChangeDepartment(draftDepartment);
    }
    if (draftRoom.trim().length >= 2 && normalizeRoomCode(draftRoom) !== roomCode) {
      onChangeRoom(normalizeRoomCode(draftRoom));
    }
    onClose();
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2200);
    } catch {
      setLinkCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-modal-title"
    >
      <div className="w-full max-w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto overflow-x-hidden">
        <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-slate-900 dark:bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="team-modal-title" className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Profilo, Stanza &amp; Opzioni
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nome, reparto, tema e utenti collegati
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi impostazioni team"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs space-y-1">
            <p className="text-slate-500 dark:text-slate-400 truncate">
              Account: <strong className="font-mono text-slate-900 dark:text-white">{userEmail}</strong>
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              Livello: <strong className="text-teal-700 dark:text-teal-400">{getRoleLabel(accountRole)}</strong>
              <span aria-hidden="true"> · </span>
              <span>
                Liste: <strong className="text-slate-900 dark:text-white">
                  {selectableLists.map((l) => l.label).join(', ')}
                </strong>
              </span>
            </p>
          </div>

          <div>
            <label htmlFor="team-user-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Nome utente
            </label>
            <input
              id="team-user-name"
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Es. Marco, Giulia, Francesco..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
            />
          </div>

          {selectableLists.length > 1 && (
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Lista reparto attiva
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {selectableLists.map((dept) => {
                  const active = draftDepartment === dept.id;
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() => setDraftDepartment(dept.id)}
                      aria-pressed={active}
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {dept.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="team-room-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Codice stanza condivisa
            </label>
            <div className="flex items-center gap-2">
              <input
                id="team-room-code"
                type="text"
                value={draftRoom}
                onChange={(e) => setDraftRoom(e.target.value.toUpperCase())}
                placeholder="Es. GENERALE"
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm font-semibold uppercase text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyInvite}
                aria-label="Copia link invito stanza"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {linkCopied ? (
                  <>
                    <Check className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                    <span className="text-teal-700 dark:text-teal-400">Copiato</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                    <span>Link</span>
                    <Copy className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Connected Users List */}
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200 tabular-nums">
              Collegati ora ({activeUsers.length})
            </p>
            {activeUsers.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Nessun altro utente connesso.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {activeUsers.map((u) => {
                  const isMe = u.clientId === myClientId;
                  return (
                    <div
                      key={u.clientId}
                      data-testid="connected-user-item"
                      className="px-3 py-2 bg-white dark:bg-slate-900 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {u.name} {isMe ? '(Tu)' : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {getRoleLabel(u.role)}
                          {u.department ? ` · ${getDepartmentLabel(u.department)}` : ''}
                        </p>
                      </div>
                      {isAccountAdmin && !isMe && u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => onKickUser(u.clientId)}
                          aria-label={`Espelli ${u.name}`}
                          className="min-h-[36px] px-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 flex items-center gap-1 shrink-0"
                        >
                          <UserX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Espelli</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Salva
            </button>
          </div>
        </form>

        {/* Consolidated App Utilities */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {onToggleDark && (
              <button
                type="button"
                onClick={onToggleDark}
                data-testid="modal-theme-toggle-btn"
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                {isDark ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                    <span>Tema Giorno</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Tema Notte</span>
                  </>
                )}
              </button>
            )}

            {onOpenReadme && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenReadme();
                }}
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                <span>Novità &amp; Guida</span>
              </button>
            )}
          </div>

          {!isInstalled && onOpenInstall && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenInstall();
              }}
              className="w-full min-h-[40px] px-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 text-xs font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-100/70 dark:hover:bg-teal-950/60 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Installa App (Android / iOS)</span>
            </button>
          )}

          {notificationPermission === 'default' && onRequestNotificationPermission && (
            <button
              type="button"
              onClick={onRequestNotificationPermission}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Bell className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <span>Attiva notifica ordini 15:00</span>
            </button>
          )}

          {nextNotificationLabel && (
            <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
              {nextNotificationLabel}
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              onLogout();
              onClose();
            }}
            className="w-full min-h-[42px] rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 px-4 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 flex items-center justify-center gap-1.5 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Esci dall’account</span>
          </button>
        </div>
      </div>
    </div>
  );
};

