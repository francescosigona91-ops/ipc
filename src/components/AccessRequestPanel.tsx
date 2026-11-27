import React from 'react';
import { Clock, Lock, Send, XCircle } from 'lucide-react';
import type {
  AccessRequest,
  AppSection,
  DepartmentListKey,
  RoomMemberPublic,
  SpecialPrivilege,
  UserAssignableSection,
  UserRole,
} from '../types/orders';
import { USER_SECTIONS } from '../types/orders';
import { getDepartmentLabel, getRoleLabel, hasRoleAccess } from '../utils/orderLogic';

interface AccessRequestPanelProps {
  role: UserRole;
  department?: DepartmentListKey;
  userName: string;
  currentMember?: RoomMemberPublic | null;
  permissionsByRole: Record<UserRole, AppSection[]>;
  intermediatePrivileges?: SpecialPrivilege[];
  accessRequests: AccessRequest[];
  onRequestAccess: (section: UserAssignableSection) => void;
  title?: string;
  subtitle?: string;
  focusSection?: UserAssignableSection;
}

export const AccessRequestPanel: React.FC<AccessRequestPanelProps> = ({
  role,
  department,
  permissionsByRole,
  intermediatePrivileges,
  currentMember,
  accessRequests,
  onRequestAccess,
  title = 'Altre sezioni',
  subtitle,
  focusSection,
}) => {
  if (role === 'admin') return null;

  const lockedSections = USER_SECTIONS.filter((sec) => {
    if (focusSection && sec.id !== focusSection) return false;
    return !hasRoleAccess(
      permissionsByRole,
      role,
      sec.id,
      intermediatePrivileges,
      currentMember
    );
  });

  if (lockedSections.length === 0) return null;

  const helperSubtitle =
    subtitle ||
    `Il tuo livello (${getRoleLabel(role)}) non è attualmente abilitato alla compilazione ordini${department ? ` per ${getDepartmentLabel(department)}` : ''}. Richiedi all’Admin l’attivazione sul tuo profilo.`;

  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
    >
      <div className="flex items-start gap-2.5">
        <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
          <Lock className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{helperSubtitle}</p>
        </div>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {lockedSections.map((sec) => {
          const latestReq = accessRequests.find(
            (r) =>
              r.section === sec.id &&
              ((currentMember?.id && r.uid === currentMember.id) || r.role === role)
          );
          const isPending = latestReq?.status === 'pending';
          const isRejected = latestReq?.status === 'rejected';

          return (
            <div
              key={sec.id}
              className="p-3 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{sec.label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{sec.description}</p>
                {isPending && (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Richiesta inviata · In attesa di Admin</span>
                  </p>
                )}
                {isRejected && (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
                    <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Richiesta precedente rifiutata</span>
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={isPending}
                onClick={() => onRequestAccess(sec.id)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  isPending
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                    : 'bg-slate-900 dark:bg-teal-700 text-white hover:bg-slate-800 dark:hover:bg-teal-600'
                }`}
              >
                <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isPending ? 'In attesa' : `Richiedi ${sec.label}`}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
