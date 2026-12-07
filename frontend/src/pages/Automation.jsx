import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Clock,
  Thermometer,
  Play,
  Plus,
  Trash2,
  CheckCircle2,
  Power,
  ShieldCheck,
  Flame,
  Snowflake,
  Bell,
  BellOff,
  Cpu
} from 'lucide-react';
import {
  getAutomations,
  createAutomation,
  updateAutomation,
  deleteAutomation,
  runAutomationManual
} from '../services/api';
import { useSmartHome } from '../context/SmartHomeContext';
import Toggle from '../components/common/Toggle';
import Modal from '../components/common/Modal';

const Automation = () => {
  const {
    appliances,
    addNotification,
    roomClimate,
    climateGuard,
    updateClimateGuardConfig
  } = useSmartHome();

  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // New rule form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggerType, setTriggerType] = useState('time');
  const [time, setTime] = useState('08:00');
  const [targetAppliance, setTargetAppliance] = useState(appliances[0]?.id || 'light-001');
  const [powerAction, setPowerAction] = useState(true);

  // Climate Guard Configuration State
  const isGuardEnabled = !!climateGuard?.isEnabled;
  const highThreshold = climateGuard?.highThreshold || 26.0;
  const lowThreshold = climateGuard?.lowThreshold || 21.0;
  const targetCoolTemp = climateGuard?.targetCoolTemp || 22;
  const notifyOnTrigger = !!climateGuard?.notifyOnTrigger;
  const lastAction = climateGuard?.lastAction;

  // AC state
  const ac = appliances.find((a) => a.id === 'ac-001');
  const isAcOn = !!ac?.reportedState?.power;
  const acTemp = ac?.reportedState?.temperature || 24;
  const acMode = ac?.reportedState?.mode || 'cool';

  const hasReading = roomClimate && roomClimate.temperature !== undefined && roomClimate.temperature !== null;
  const currentTemp = hasReading ? Number(roomClimate.temperature) : null;
  const currentHumidity = roomClimate && roomClimate.humidity !== undefined ? Number(roomClimate.humidity) : null;

  const loadRules = async () => {
    try {
      const res = await getAutomations();
      if (res.data?.data) {
        setRules(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching automations:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRules();
  }, []);

  const handleToggleRule = async (rule) => {
    const updated = !rule.isEnabled;
    try {
      await updateAutomation(rule.id, { isEnabled: updated });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isEnabled: updated } : r)));
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Update Failed',
        message: 'Could not toggle automation rule'
      });
    }
  };

  const handleRunNow = async (ruleId) => {
    try {
      const res = await runAutomationManual(ruleId);
      if (res.data?.confirmed === false) {
        addNotification({
          type: 'warning',
          title: 'Scene Partially Unconfirmed',
          message: 'Automation triggered, but one or more appliances could not confirm (device offline or unreachable).'
        });
      } else {
        addNotification({
          type: 'success',
          title: 'Scene Executed',
          message: 'Automation scene commands confirmed by hardware.'
        });
      }
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Execution Failed',
        message: 'Could not trigger scene'
      });
    }
  };

  const handleDelete = async (ruleId) => {
    try {
      await deleteAutomation(ruleId);
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      addNotification({
        type: 'info',
        title: 'Rule Deleted',
        message: 'Automation rule was removed.'
      });
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Delete Failed',
        message: 'Could not remove rule'
      });
    }
  };

  const handleToggleGuard = async (checked) => {
    await updateClimateGuardConfig({ isEnabled: checked });
    addNotification({
      type: 'info',
      title: 'Climate Guard Updated',
      message: checked ? 'Climate Guard is now actively monitoring.' : 'Climate Guard has been paused.'
    });
  };

  const handleToggleNotify = async (checked) => {
    await updateClimateGuardConfig({ notifyOnTrigger: checked });
    addNotification({
      type: 'info',
      title: 'Notification Setting',
      message: checked ? 'Popup notifications enabled for climate triggers.' : 'Popup notifications muted.'
    });
  };

  const handleAdjustHigh = (delta) => {
    const updated = Math.min(35, Math.max(22, highThreshold + delta));
    updateClimateGuardConfig({ highThreshold: updated });
  };

  const handleAdjustLow = (delta) => {
    const updated = Math.min(25, Math.max(15, lowThreshold + delta));
    updateClimateGuardConfig({ lowThreshold: updated });
  };

  const handleAdjustCoolTemp = (delta) => {
    const updated = Math.min(28, Math.max(16, targetCoolTemp + delta));
    updateClimateGuardConfig({ targetCoolTemp: updated });
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;

    const payload = {
      name: name.trim(),
      description: description.trim() || 'Custom user automation rule',
      triggerType,
      triggerConfig: triggerType === 'time' ? { time } : { sensor: 'temp', threshold: 28 },
      actions: [
        {
          applianceId: targetAppliance,
          action: 'set',
          payload: { power: powerAction }
        }
      ],
      isEnabled: true
    };

    try {
      const res = await createAutomation(payload);
      if (res.data?.success) {
        setRules((prev) => [...prev, res.data.data]);
        setIsModalOpen(false);
        setName('');
        setDescription('');
        addNotification({
          type: 'success',
          title: 'Rule Created',
          message: `Automation "${res.data.data.name}" is now active.`
        });
      }
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Failed to Create',
        message: 'Could not save automation rule'
      });
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[13px] uppercase font-bold tracking-widest text-[#52607A]">
            Smart Scheduling · Environmental Automation
          </span>
          <h1 className="text-[28px] sm:text-[34px] font-bold text-[#14213D] tracking-tight leading-none mt-1 flex items-center gap-2.5">
            <Sparkles className="w-7 h-7 text-[#137C77]" />
            Automation & Smart Scenes
          </h1>
          <p className="text-sm text-[#52607A] mt-1.5 font-medium">
            Program closed-loop environmental controls, diurnal schedules, and cross-device scene automations.
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#243B6B] hover:bg-[#1a2d52] text-white font-bold text-xs shadow-sm hover:shadow transition-all active:scale-95 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Custom Rule</span>
        </button>
      </header>

      {/* SECTION 1: Auto AC Climate Guard (Environmental Automation) */}
      <section className="bg-white border border-[#D5DDEA] rounded-[22px] p-6 lg:p-7 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#D5DDEA] gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#137C77]/10 text-[#137C77] flex items-center justify-center border border-[#137C77]/25 shadow-sm">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-bold text-[#14213D]">
                  Auto AC Climate Guard
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E2E9F5] text-[#243B6B] border border-[#D5DDEA]">
                  DHT22 Closed Loop
                </span>
              </div>
              <p className="text-xs text-[#52607A] mt-0.5 font-medium">
                Autonomous temperature stabilization based on real-time sensor feedback
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto">
            <span className={`text-xs font-bold ${isGuardEnabled ? 'text-[#137C77]' : 'text-slate-500'}`}>
              {isGuardEnabled ? 'Active' : 'Paused'}
            </span>
            <Toggle
              id="toggle-automation-climate-guard"
              checked={isGuardEnabled}
              onChange={handleToggleGuard}
            />
          </div>
        </div>

        {/* Configuration Tiles Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Tile 1: Auto-Cool Above */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#52607A] flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-rose-500" />
                Auto-Cool Above
              </span>
              <span className="text-base font-extrabold text-rose-600">{highThreshold}°C</span>
            </div>
            <p className="text-[11px] text-[#52607A]">Action: Turn AC ON to cool room</p>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#8A96AB] font-medium">Adjust limit</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAdjustHigh(-1)}
                  className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 text-[#14213D] flex items-center justify-center text-xs font-bold border border-[#CBD5E1] shadow-sm transition-colors"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustHigh(1)}
                  className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 text-[#14213D] flex items-center justify-center text-xs font-bold border border-[#CBD5E1] shadow-sm transition-colors"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Tile 2: Auto-Off Below */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#52607A] flex items-center gap-1.5">
                <Snowflake className="w-4 h-4 text-cyan-600" />
                Auto-Off Below
              </span>
              <span className="text-base font-extrabold text-cyan-700">{lowThreshold}°C</span>
            </div>
            <p className="text-[11px] text-[#52607A]">Action: Turn AC OFF / Standby</p>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#8A96AB] font-medium">Adjust limit</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAdjustLow(-1)}
                  className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 text-[#14213D] flex items-center justify-center text-xs font-bold border border-[#CBD5E1] shadow-sm transition-colors"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustLow(1)}
                  className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 text-[#14213D] flex items-center justify-center text-xs font-bold border border-[#CBD5E1] shadow-sm transition-colors"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Tile 3: Target Cool Temp */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#52607A] flex items-center gap-1.5">
                <Thermometer className="w-4 h-4 text-[#137C77]" />
                Target AC Temp
              </span>
              <span className="text-base font-extrabold text-[#137C77]">{targetCoolTemp}°C</span>
            </div>
            <p className="text-[11px] text-[#52607A]">Dispatched AC cooling setpoint</p>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#8A96AB] font-medium">Adjust temp</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAdjustCoolTemp(-1)}
                  className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 text-[#14213D] flex items-center justify-center text-xs font-bold border border-[#CBD5E1] shadow-sm transition-colors"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustCoolTemp(1)}
                  className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 text-[#14213D] flex items-center justify-center text-xs font-bold border border-[#CBD5E1] shadow-sm transition-colors"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Tile 4: Toast Popup Notification Setting */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#52607A] flex items-center gap-1.5">
                  {notifyOnTrigger ? <Bell className="w-4 h-4 text-[#243B6B]" /> : <BellOff className="w-4 h-4 text-slate-400" />}
                  Popup Alerts
                </span>
                <span className={`text-[11px] font-bold ${notifyOnTrigger ? 'text-[#243B6B]' : 'text-slate-500'}`}>
                  {notifyOnTrigger ? 'Enabled' : 'Muted'}
                </span>
              </div>
              <p className="text-[11px] text-[#52607A] mt-1 leading-relaxed">
                Show popup toast on screen when climate triggers
              </p>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#8A96AB] font-medium">Auto-popups</span>
              <Toggle
                size="sm"
                id="toggle-climate-notify"
                checked={notifyOnTrigger}
                onChange={handleToggleNotify}
              />
            </div>
          </div>
        </div>

        {/* Live Status Strip */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-2xl bg-[#F1F5F9]/80 border border-[#E2E8F0]">
          {/* Status info */}
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#52607A]">
            <div className="flex items-center gap-2">
              <span>Room AC:</span>
              <span className="inline-flex items-center gap-1.5 font-bold text-[#14213D]">
                <span className={`w-2 h-2 rounded-full ${isAcOn ? 'bg-[#137C77] animate-pulse' : 'bg-slate-400'}`} />
                {isAcOn ? `Running (${acMode.toUpperCase()} @ ${acTemp}°C)` : 'Standby (Off)'}
              </span>
            </div>
            <span className="text-slate-300">|</span>
            <div className="flex items-center gap-2">
              <span>Current DHT22:</span>
              <span className="font-bold text-[#14213D]">
                {hasReading ? `${currentTemp.toFixed(1)}°C • ${currentHumidity !== null ? currentHumidity.toFixed(1) : '--'}%` : 'No reading yet'}
              </span>
            </div>
            {lastAction && lastAction.type !== 'none' && (
              <>
                <span className="text-slate-300">|</span>
                <span className="text-[#137C77] font-semibold truncate max-w-sm">
                  {lastAction.description}
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 2: Custom Scheduled Routines & Scene Rules */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#14213D]">
            Custom Scheduled Rules & Scenes
          </h2>
          <span className="text-xs font-bold text-[#52607A]">
            {rules.length} {rules.length === 1 ? 'Rule' : 'Rules'} Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {rules.map((rule) => {
            const isTime = rule.triggerType === 'time';
            return (
              <div
                key={rule.id}
                className={`bg-white border rounded-[22px] p-5 sm:p-6 shadow-sm transition-all duration-200 flex flex-col justify-between ${
                  rule.isEnabled
                    ? 'border-[#D5DDEA] hover:border-[#243B6B]/40 hover:shadow-md'
                    : 'border-slate-200 bg-slate-50/70 opacity-80'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between mb-3.5">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold transition-colors ${
                          isTime
                            ? 'bg-[#137C77]/10 text-[#137C77] border border-[#137C77]/25'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {isTime ? <Clock className="w-5 h-5" /> : <Thermometer className="w-5 h-5" />}
                      </div>
                      <div>
                        <h3 className="font-bold text-[#14213D] text-base leading-tight">
                          {rule.name}
                        </h3>
                        <span className="text-[11px] font-bold text-[#52607A] uppercase tracking-wider mt-0.5 block">
                          {isTime ? `Time: ${rule.triggerConfig?.time || '07:00'}` : 'Sensor Condition'}
                        </span>
                      </div>
                    </div>

                    <Toggle
                      size="sm"
                      id={`rule-toggle-${rule.id}`}
                      checked={rule.isEnabled}
                      onChange={() => handleToggleRule(rule)}
                    />
                  </div>

                  <p className="text-xs sm:text-sm text-[#52607A] leading-relaxed mb-4 font-medium">
                    {rule.description}
                  </p>

                  {/* Target appliances chips */}
                  <div className="space-y-1.5 mb-4">
                    <span className="text-[10px] text-[#8A96AB] uppercase tracking-wider font-bold">
                      Target Actions
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {rule.actions?.map((act, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-[#E2E9F5] border border-[#D5DDEA] text-[11px] text-[#14213D] font-mono font-bold"
                        >
                          {act.applianceId}: <span className={act.payload?.power ? 'text-[#137C77]' : 'text-slate-500'}>{act.payload?.power ? 'ON' : 'OFF'}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="flex items-center justify-between pt-3.5 border-t border-[#D5DDEA]/80 mt-2">
                  <button
                    onClick={() => handleRunNow(rule.id)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#137C77]/10 hover:bg-[#137C77]/20 border border-[#137C77]/25 text-[#137C77] text-xs font-bold transition-all active:scale-95"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Run Now</span>
                  </button>

                  <button
                    onClick={() => handleDelete(rule.id)}
                    className="p-2 text-[#8A96AB] hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                    title="Delete Rule"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}

          {rules.length === 0 && !loading && (
            <div className="col-span-full bg-white border border-[#D5DDEA] rounded-[24px] p-12 text-center shadow-sm">
              <div className="w-14 h-14 rounded-2xl bg-[#E2E9F5] text-[#137C77] flex items-center justify-center mx-auto mb-4">
                <Sparkles className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-[#14213D]">No Custom Rules Yet</h3>
              <p className="text-sm text-[#52607A] max-w-md mx-auto mt-1.5 font-medium">
                Create routine scenes, diurnal schedules, or custom appliance rules.
              </p>
              <button
                onClick={() => setIsModalOpen(true)}
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#243B6B] hover:bg-[#1a2d52] text-white font-bold text-xs shadow-sm transition-all active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>Create Your First Rule</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Create Automation Modal */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Create Smart Automation Rule">
        <form onSubmit={handleCreateRule} className="space-y-4">
          <div>
            <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">Rule Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sunset Ambiance Scene"
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] placeholder-[#8A96AB] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Automatically activate gentle warm lights"
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] placeholder-[#8A96AB] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">
                Trigger Type
              </label>
              <select
                value={triggerType}
                onChange={(e) => setTriggerType(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
              >
                <option value="time">Time Schedule</option>
                <option value="sensor">Sensor Threshold</option>
              </select>
            </div>

            {triggerType === 'time' && (
              <div>
                <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">
                  Execution Time
                </label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
                />
              </div>
            )}
          </div>

          {/* Action Mapping */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">
                Target Appliance
              </label>
              <select
                value={targetAppliance}
                onChange={(e) => setTargetAppliance(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
              >
                {appliances.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.room})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">Action</label>
              <select
                value={powerAction ? 'on' : 'off'}
                onChange={(e) => setPowerAction(e.target.value === 'on')}
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
              >
                <option value="on">Turn ON</option>
                <option value="off">Turn OFF</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#D5DDEA]">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] hover:bg-[#E2E9F5] text-[#52607A] hover:text-[#14213D] text-xs font-bold transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#243B6B] hover:bg-[#1a2d52] text-white text-xs font-bold shadow-sm transition-all active:scale-95"
            >
              Save Rule
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Automation;
