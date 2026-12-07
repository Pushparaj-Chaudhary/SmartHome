import React from 'react';
import { useSmartHome } from '../../context/SmartHomeContext';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

const ToastContainer = () => {
  const { notifications, removeNotification } = useSmartHome();

  if (!notifications.length) return null;

  const typeConfig = {
    success: {
      icon: <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />,
      cardClass: 'bg-white border-emerald-200 shadow-emerald-900/10',
      iconBoxClass: 'bg-emerald-50 border-emerald-100'
    },
    error: {
      icon: <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />,
      cardClass: 'bg-white border-rose-200 shadow-rose-900/10',
      iconBoxClass: 'bg-rose-50 border-rose-100'
    },
    warning: {
      icon: <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />,
      cardClass: 'bg-white border-amber-200 shadow-amber-900/10',
      iconBoxClass: 'bg-amber-50 border-amber-100'
    },
    info: {
      icon: <Info className="w-5 h-5 text-[#137C77] shrink-0" />,
      cardClass: 'bg-white border-[#D5DDEA] shadow-[#14213D]/10',
      iconBoxClass: 'bg-[#137C77]/10 border-[#137C77]/20'
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-[110] flex flex-col gap-3 max-w-sm w-full pointer-events-none">
      {notifications.map((notif) => {
        const conf = typeConfig[notif.type] || typeConfig.info;
        return (
          <div
            key={notif.id}
            className={`pointer-events-auto flex items-start gap-3.5 p-4 rounded-2xl border shadow-xl transition-all duration-300 animate-in slide-in-from-right-5 ${conf.cardClass}`}
          >
            <div className={`p-2 rounded-xl border shrink-0 flex items-center justify-center ${conf.iconBoxClass}`}>
              {conf.icon}
            </div>
            <div className="flex-1 min-w-0 pt-0.5">
              {notif.title && (
                <h4 className="text-[13px] font-bold text-[#14213D] leading-tight mb-1">{notif.title}</h4>
              )}
              <p className="text-xs text-[#52607A] leading-relaxed font-medium">{notif.message}</p>
            </div>
            <button
              onClick={() => removeNotification(notif.id)}
              aria-label="Close notification"
              className="text-[#8A96AB] hover:text-[#14213D] hover:bg-slate-100 p-1.5 rounded-lg transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default ToastContainer;
