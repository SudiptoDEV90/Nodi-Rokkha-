import { Bell, CheckCheck, X } from 'lucide-react';
import type { PortalNotification } from '../types/nodi';
import { markNotificationRead } from '../services/firestoreService';

interface NotificationsModalProps {
  isOpen: boolean;
  isSignedIn: boolean;
  notifications: PortalNotification[];
  onClose: () => void;
}

export function NotificationsModal({
  isOpen,
  isSignedIn,
  notifications,
  onClose,
}: NotificationsModalProps) {
  if (!isOpen) return null;

  const unreadItems = notifications.filter((n) => !n.isRead);

  const handleMarkAllRead = async () => {
    await Promise.all(unreadItems.map((n) => markNotificationRead(n.id)));
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white border border-stone-200 rounded-t-2xl sm:rounded-xl max-w-lg w-full p-5 sm:p-6 space-y-4 max-h-[88dvh] flex flex-col pb-safe">
        <div className="w-10 h-1 rounded-full bg-stone-300 mx-auto sm:hidden shrink-0" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-stone-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#0e5a6d] shrink-0" />
            <div>
              <h2 className="font-display text-xl font-semibold text-stone-900">
                Notifications
              </h2>
              <p className="text-xs text-stone-500">
                Volunteer approvals, NID verifications, and portal updates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center text-stone-500 hover:text-stone-900 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isSignedIn && unreadItems.length > 0 && (
          <div className="flex items-center justify-between text-xs text-stone-600 shrink-0">
            <span>{unreadItems.length} unread notification(s)</span>
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1 font-medium text-[#0e5a6d] hover:underline py-1.5"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all as read
            </button>
          </div>
        )}

        <div className="space-y-2.5 overflow-y-auto pr-1 flex-1 min-h-0">
          {!isSignedIn ? (
            <div className="py-10 text-center text-sm text-stone-500 border border-dashed border-stone-200 rounded-lg px-4">
              Log in to your account to view volunteer approvals, NID verification results, and
              system updates.
            </div>
          ) : notifications.length === 0 ? (
            <div className="py-10 text-center text-sm text-stone-500 border border-dashed border-stone-200 rounded-lg px-4">
              No notifications yet. When an administrator approves your volunteer application or a
              resident NID registration you submitted, it will appear here.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                  n.isRead
                    ? 'bg-stone-50 border-stone-200 text-stone-600'
                    : 'bg-[#0e5a6d]/6 border-[#0e5a6d]/25 text-stone-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{n.title}</span>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="text-[11px] font-medium text-[#0e5a6d] hover:underline whitespace-nowrap shrink-0 py-1 px-1.5"
                    >
                      Mark read
                    </button>
                  )}
                </div>
                <p className="leading-relaxed">{n.message}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
