import React, { useState } from 'react';
import {
  Home,
  Power,
  Lightbulb,
  CheckCircle2,
  ChevronRight,
  Plus
} from 'lucide-react';
import { useSmartHome } from '../context/SmartHomeContext';
import LightCard from '../components/appliances/LightCard';
import FanCard from '../components/appliances/FanCard';
import ACCard from '../components/appliances/ACCard';
import RefrigeratorCard from '../components/appliances/RefrigeratorCard';
import WashingMachineCard from '../components/appliances/WashingMachineCard';
import TVCard from '../components/appliances/TVCard';

const Rooms = () => {
  const { appliances, rooms, control, setIsAddModalOpen, addNotification } = useSmartHome();
  const availableRooms = rooms.filter((r) => r !== 'All');

  const [selectedRoom, setSelectedRoom] = useState(availableRooms[0] || 'Living Room');

  const roomAppliances = appliances.filter((a) => a.room === selectedRoom);
  const activeCount = roomAppliances.filter((a) => a.reportedState?.power).length;

  const handleTurnOffRoom = () => {
    roomAppliances.forEach((app) => {
      if (app.reportedState?.power) {
        control(app.id, { power: false });
      }
    });
    addNotification({
      type: 'info',
      title: `${selectedRoom} Devices`,
      message: `All devices in ${selectedRoom} have been turned off.`
    });
  };

  const handleTurnOnLights = () => {
    roomAppliances
      .filter((a) => a.type === 'light')
      .forEach((app) => {
        control(app.id, { power: true, brightness: 80 });
      });
    addNotification({
      type: 'success',
      title: `${selectedRoom} Lights`,
      message: `Turned on all lights in ${selectedRoom}.`
    });
  };

  const renderCard = (appliance) => {
    switch (appliance.type) {
      case 'light':
        return <LightCard key={appliance.id} appliance={appliance} />;
      case 'fan':
        return <FanCard key={appliance.id} appliance={appliance} />;
      case 'ac':
        return <ACCard key={appliance.id} appliance={appliance} />;
      case 'refrigerator':
        return <RefrigeratorCard key={appliance.id} appliance={appliance} />;
      case 'washing_machine':
        return <WashingMachineCard key={appliance.id} appliance={appliance} />;
      case 'tv':
        return <TVCard key={appliance.id} appliance={appliance} />;
      default:
        return <LightCard key={appliance.id} appliance={appliance} />;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Page Header */}
      <header>
        <span className="text-[13px] uppercase font-bold tracking-widest text-[#52607A]">
          Zone Control · Living Spaces
        </span>
        <h1 className="text-[28px] sm:text-[34px] font-bold text-[#14213D] tracking-tight leading-none mt-1">
          Room Management
        </h1>
        <p className="text-sm text-[#52607A] mt-1.5 font-medium">
          Monitor and execute batch commands across designated household zones.
        </p>
      </header>

      {/* Room Selection Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {availableRooms.map((roomName) => {
          const roomApps = appliances.filter((a) => a.room === roomName);
          const activeInRoom = roomApps.filter((a) => a.reportedState?.power).length;
          const isSelected = selectedRoom === roomName;

          return (
            <button
              key={roomName}
              onClick={() => setSelectedRoom(roomName)}
              className={`p-4 rounded-[20px] text-left transition-all ${
                isSelected
                  ? 'bg-white border-2 border-[#243B6B] shadow-md ring-2 ring-[#243B6B]/15'
                  : 'bg-white border border-[#D5DDEA] hover:border-[#243B6B]/40 hover:shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                    isSelected ? 'bg-[#243B6B] text-white' : 'bg-[#E2E9F5] text-[#52607A]'
                  }`}
                >
                  <Home className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold text-[#8A96AB] uppercase tracking-wider">
                  {roomApps.length} dev
                </span>
              </div>
              <h3 className="font-bold text-sm text-[#14213D]">{roomName}</h3>
              <p className="text-[11px] mt-0.5">
                <span className={activeInRoom > 0 ? 'text-[#137C77] font-bold' : 'text-[#8A96AB]'}>
                  {activeInRoom} active
                </span>
              </p>
            </button>
          );
        })}
      </div>

      {/* Room Controls Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-[22px] bg-white border border-[#D5DDEA] shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-[#14213D] flex items-center gap-2">
            <span>{selectedRoom} Controls</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#137C77]/10 text-[#137C77] border border-[#137C77]/25 font-bold">
              {roomAppliances.length} Appliances
            </span>
          </h2>
          <p className="text-xs text-[#52607A] font-medium mt-0.5">
            {activeCount} of {roomAppliances.length} appliances currently powered on
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleTurnOnLights}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-[#E2E9F5] border border-[#D5DDEA] text-[#14213D] text-xs font-bold transition-all shadow-sm"
          >
            <Lightbulb className="w-4 h-4 text-amber-500" />
            <span>Lights On</span>
          </button>

          <button
            onClick={handleTurnOffRoom}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 text-xs font-bold transition-all shadow-sm"
          >
            <Power className="w-4 h-4" />
            <span>Turn All Off</span>
          </button>
        </div>
      </div>

      {/* Appliances in Selected Room */}
      {roomAppliances.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {roomAppliances.map((app) => renderCard(app))}
        </div>
      ) : (
        <div className="p-8 text-center rounded-[22px] bg-white border border-[#D5DDEA] text-[#52607A] text-xs font-medium">
          No appliances currently assigned to {selectedRoom}.
        </div>
      )}
    </div>
  );
};

export default Rooms;
