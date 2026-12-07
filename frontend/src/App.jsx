import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SmartHomeProvider } from './context/SmartHomeContext';
import { AetherVoiceProvider } from './context/AetherVoiceContext';

import DashboardLayout from './components/layout/DashboardLayout';
import Dashboard from './pages/Dashboard';
import AppliancesPage from './pages/AppliancesPage';
import Automation from './pages/Automation';
import EnergyMonitoring from './pages/EnergyMonitoring';
import DeviceSettings from './pages/DeviceSettings';
import Profile from './pages/Profile';
import AetherAssistant from './pages/AetherAssistant';
import Login from './pages/Login';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SmartHomeProvider>
          <AetherVoiceProvider>
            <Routes>
              <Route path="/login" element={<Login />} />

              <Route path="/" element={<DashboardLayout />}>
                <Route index element={<Dashboard />} />
                <Route path="rooms" element={<Navigate to="/" replace />} />
                <Route path="appliances" element={<AppliancesPage />} />
                <Route path="automation" element={<Automation />} />
                <Route path="energy" element={<EnergyMonitoring />} />
                <Route path="devices" element={<DeviceSettings />} />
                <Route path="assistant" element={<AetherAssistant />} />
                <Route path="profile" element={<Profile />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AetherVoiceProvider>
        </SmartHomeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
