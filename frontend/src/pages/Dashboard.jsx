import React, { useState, useMemo, useCallback } from 'react';
import { PowerOff, CheckCircle2, AlertTriangle, WifiOff, Loader2, Thermometer } from 'lucide-react';
import { useSmartHome } from '../context/SmartHomeContext';
import ApplianceCard from '../components/dashboard/ApplianceCard';
import ApplianceControlModal from '../components/dashboard/ApplianceControlModal';
import RoomClimateCard from '../components/dashboard/RoomClimateCard';

const Dashboard = () => {
  const {
    appliances,
    rooms,
    activeRoom,
    setActiveRoom,
    control,
    devices,
    mqttConnected,
    localBridgeConnected,
    addNotification,
    roomClimate
  } = useSmartHome();

  const [selectedApplianceId, setSelectedApplianceId] = useState(null);
  const [isTurningAllOff, setIsTurningAllOff] = useState(false);

  const handleCloseModal = useCallback(() => {
    setSelectedApplianceId(null);
  }, []);

  // Check connectivity to each individual ESP32 hardware node
  const node1 = devices.find((d) => d.id === 'esp32-node-01');
  const node2 = devices.find((d) => d.id === 'esp32-node-02');
  const isNode1Online = node1?.connectionStatus === 'online';
  const isNode2Online = node2?.connectionStatus === 'online';
  const totalOnlineNodes = (isNode1Online ? 1 : 0) + (isNode2Online ? 1 : 0);

  // Filter appliances based on the selected room
  const filteredAppliances = useMemo(() => {
    if (!activeRoom || activeRoom === 'All') return appliances;
    return appliances.filter((app) => app.room === activeRoom);
  }, [appliances, activeRoom]);

  // Compute live count of running appliances ONLY on online hardware nodes
  const runningCount = useMemo(() => {
    return appliances.filter((app) => {
      const node = devices.find((d) => d.id === app.deviceId);
      const isOnline = node ? node.connectionStatus === 'online' : false;
      return isOnline && !!app.reportedState?.power;
    }).length;
  }, [appliances, devices]);

  // Turn all running appliances off with confirmation reporting
  const handleTurnAllOff = async () => {
    const runningApps = appliances.filter((app) => !!app.reportedState?.power);
    if (runningApps.length === 0) {
      addNotification({
        type: 'info',
        title: 'All Appliances Off',
        message: 'No appliances are currently powered on.'
      });
      return;
    }

    setIsTurningAllOff(true);
    let successCount = 0;
    let failCount = 0;

    for (const app of runningApps) {
      const res = await control(app.id, { power: false }, { wait: true });
      if (res && res.success) {
        successCount++;
      } else {
        failCount++;
      }
    }

    setIsTurningAllOff(false);

    if (failCount > 0) {
      addNotification({
        type: 'warning',
        title: 'Turn All Off Incomplete',
        message: `Turned off ${successCount} appliance(s); ${failCount} unconfirmed by hardware.`
      });
    } else {
      addNotification({
        type: 'success',
        title: 'Turn All Off',
        message: `Successfully turned off ${successCount} appliance${successCount === 1 ? '' : 's'}.`
      });
    }
  };

  // Keep modal appliance synced with live state
  const activeModalAppliance = useMemo(() => {
    if (!selectedApplianceId) return null;
    return appliances.find((a) => a.id === selectedApplianceId) || null;
  }, [appliances, selectedApplianceId]);

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Multi-Node Hardware Synchronization Banner */}
      {totalOnlineNodes < 2 && (
        <div className="bg-amber-50/90 border border-amber-200/90 rounded-[20px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm text-amber-950">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 flex items-center justify-center shrink-0 text-amber-700">
              <WifiOff className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-amber-900">
                {totalOnlineNodes === 0
                  ? 'All ESP32 Hardware Nodes Disconnected'
                  : isNode2Online
                  ? 'ESP32 Node 2 (Hall & Kitchen) is Online · ESP32 Node 1 (Bedroom) is Disconnected'
                  : 'ESP32 Node 1 (Bedroom) is Online · ESP32 Node 2 (Hall & Kitchen) is Disconnected'}
              </h4>
              <p className="text-xs text-amber-700 mt-0.5">
                {totalOnlineNodes === 0
                  ? 'Connect your ESP32 boards to the "Hp" Hotspot to sync hardware in real time.'
                  : isNode2Online
                  ? 'Hall Light, Refrigerator & Washing Machine are fully synchronized. Power on ESP32 #1 to control Bedroom appliances.'
                  : 'Bedroom Light, Fan, AC, and TV are fully synchronized. Power on ESP32 #2 to control Hall & Kitchen appliances.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                isNode1Online
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white text-slate-400 border-slate-200 line-through'
              }`}
            >
              Node 1: {isNode1Online ? 'Online' : 'Offline'}
            </span>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                isNode2Online
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white text-slate-400 border-slate-200 line-through'
              }`}
            >
              Node 2: {isNode2Online ? 'Online' : 'Offline'}
            </span>
          </div>
        </div>
      )}

      {/* ========================================================
          1. HEADER
          - Small uppercase eyebrow
          - Page title ("My Appliances", 38px bold #14213D)
          - "Turn all off" button on the right (min 48px touch target)
         ======================================================== */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[13px] uppercase font-bold tracking-widest text-[#52607A]">
            Smart Home · Connected Devices
          </span>
          <h1 className="text-[32px] sm:text-[38px] font-bold text-[#14213D] tracking-tight leading-none mt-1">
            My Appliances
          </h1>
        </div>

        <button
          type="button"
          onClick={handleTurnAllOff}
          disabled={isTurningAllOff || runningCount === 0}
          aria-label="Turn off all running appliances"
          className="min-h-[48px] px-5 py-3 rounded-xl bg-white border border-[#D5DDEA] text-[#14213D] hover:bg-[#E2E9F5] hover:border-[#BFC9DA] active:scale-95 disabled:opacity-50 disabled:pointer-events-none font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2.5 self-start sm:self-auto"
        >
          {isTurningAllOff ? (
            <Loader2 className="w-4 h-4 text-[#8A96AB] animate-spin" />
          ) : (
            <PowerOff className="w-4 h-4 text-[#8A96AB]" />
          )}
          <span>{isTurningAllOff ? 'Turning off...' : 'Turn all off'}</span>
        </button>
      </header>

      {/* ========================================================
          2. ROOM SELECTOR
          - Pill buttons (All + each room)
          - Each showing device count
          - Selected pill = navy #243B6B with white text
          - Touch target min 48px height
         ======================================================== */}
      <nav aria-label="Room filter selector" className="flex items-center gap-2.5 overflow-x-auto pb-2 scrollbar-none">
        {rooms.map((room) => {
          const count =
            room === 'All'
              ? appliances.length
              : appliances.filter((a) => a.room === room).length;
          const isSelected = activeRoom === room;

          return (
            <button
              key={room}
              type="button"
              onClick={() => setActiveRoom(room)}
              aria-pressed={isSelected}
              className={`min-h-[48px] px-5 py-2.5 rounded-full font-semibold text-sm transition-all duration-150 flex items-center gap-2 whitespace-nowrap select-none ${
                isSelected
                  ? 'bg-[#243B6B] text-white shadow-sm ring-2 ring-[#243B6B]/20'
                  : 'bg-white border border-[#D5DDEA] text-[#52607A] hover:border-[#BFC9DA] hover:text-[#14213D] active:scale-95'
              }`}
            >
              <span>{room}</span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                  isSelected ? 'bg-white/20 text-white' : 'bg-[#E2E9F5] text-[#52607A]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* ========================================================
          3. SUMMARY ROW
          - 4 stat cards (Running now, Room Climate, Appliances shown, Selected room)
          - #FFFFFF with 1px border #D5DDEA, radius 20-22px, soft spacing
         ======================================================== */}
      <section aria-label="Appliance summary stats" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {/* Stat Card 1: Running now */}
        <div className="bg-white border border-[#D5DDEA] rounded-[22px] p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
              Running Now
            </span>
            <span
              className={`w-3 h-3 rounded-full ${
                runningCount > 0 ? 'bg-[#137C77] ring-4 ring-[#137C77]/20 animate-pulse' : 'bg-[#8A96AB]'
              }`}
            />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl sm:text-4xl font-bold text-[#14213D]">
              {runningCount}
            </span>
            <span className="text-xs font-semibold text-[#52607A]">
              of {appliances.length} active
            </span>
          </div>
        </div>

        {/* Stat Card 2: Room Climate (DHT22 Sensor) */}
        <div className="bg-white border border-[#D5DDEA] rounded-[22px] p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A] flex items-center gap-1.5">
              <Thermometer className="w-3.5 h-3.5 text-cyan-600" />
              Room Climate
            </span>
            <span
              className={`w-3 h-3 rounded-full ${
                roomClimate?.temperature !== null && roomClimate?.temperature !== undefined && !roomClimate?.isStale
                  ? 'bg-emerald-500 ring-4 ring-emerald-500/20'
                  : 'bg-[#8A96AB]'
              }`}
            />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            {roomClimate?.temperature !== null && roomClimate?.temperature !== undefined ? (
              <>
                <span className="text-3xl sm:text-4xl font-bold text-[#14213D]">
                  {Number(roomClimate.temperature).toFixed(1)}°
                </span>
                <span className="text-xs font-semibold text-[#52607A]">
                  {roomClimate.humidity !== null && roomClimate.humidity !== undefined
                    ? `${Number(roomClimate.humidity).toFixed(0)}% RH`
                    : '°C'}
                </span>
              </>
            ) : (
              <span className="text-xl font-bold text-[#8A96AB]">
                No sensor data
              </span>
            )}
          </div>
        </div>

        {/* Stat Card 3: Appliances shown */}
        <div className="bg-white border border-[#D5DDEA] rounded-[22px] p-5 shadow-sm flex flex-col justify-between">
          <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
            Appliances Shown
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl sm:text-4xl font-bold text-[#14213D]">
              {filteredAppliances.length}
            </span>
            <span className="text-xs font-semibold text-[#52607A]">
              in current view
            </span>
          </div>
        </div>

        {/* Stat Card 4: Selected room */}
        <div className="bg-white border border-[#D5DDEA] rounded-[22px] p-5 shadow-sm flex flex-col justify-between">
          <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
            Selected Room
          </span>
          <div className="mt-3 truncate">
            <span className="text-2xl sm:text-3xl font-bold text-[#14213D] truncate block">
              {activeRoom === 'All' ? 'All Rooms' : activeRoom}
            </span>
          </div>
        </div>
      </section>

      {/* Room Climate Telemetry & Climate Guard Panel */}
      {(activeRoom === 'All' || activeRoom === 'Bedroom') && (
        <section aria-label="Room climate telemetry card">
          <RoomClimateCard />
        </section>
      )}

      {/* ========================================================
          4. APPLIANCE GRID
          - Responsive grid (auto-fill, min 240px)
          - Each appliance is ONE large clickable card
          - Zero controls on card itself
         ======================================================== */}
      <section aria-label="Appliances grid">
        {filteredAppliances.length === 0 ? (
          <div className="bg-white border border-[#D5DDEA] rounded-[22px] p-12 text-center flex flex-col items-center justify-center">
            <p className="text-base font-semibold text-[#14213D]">No appliances found in this room</p>
            <p className="text-xs text-[#52607A] mt-1">Select another room or add a new appliance.</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-5 sm:gap-6">
            {filteredAppliances.map((appliance) => {
              const node = devices.find((d) => d.id === appliance.deviceId);
              const isNodeOnline = node ? node.connectionStatus === 'online' : false;
              return (
                <ApplianceCard
                  key={appliance.id}
                  appliance={appliance}
                  isNodeOnline={isNodeOnline}
                  nodeName={node?.name || appliance.hardware?.nodeName || appliance.deviceId}
                  onClick={(app) => setSelectedApplianceId(app.id)}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* ========================================================
          5. APPLIANCE CONTROL MODAL
          - Opens on card click
          - Closes on backdrop click or close button
          - Immediate state updates
         ======================================================== */}
      <ApplianceControlModal
        appliance={activeModalAppliance}
        isNodeOnline={
          activeModalAppliance
            ? devices.find((d) => d.id === activeModalAppliance.deviceId)?.connectionStatus === 'online'
            : true
        }
        nodeName={
          activeModalAppliance
            ? devices.find((d) => d.id === activeModalAppliance.deviceId)?.name || activeModalAppliance.hardware?.nodeName
            : null
        }
        isOpen={!!activeModalAppliance}
        onClose={handleCloseModal}
        onControl={control}
      />
    </div>
  );
};

export default Dashboard;
