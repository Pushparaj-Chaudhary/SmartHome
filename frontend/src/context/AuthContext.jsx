import React, { createContext, useContext, useState, useEffect } from 'react';
import { loginUser, registerUser, getCurrentUser } from '../services/api';
import { disconnectSocket, initSocket } from '../services/socket';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('smarthome_user');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      localStorage.removeItem('smarthome_user');
      return null;
    }
  });

  const [token, setToken] = useState(() => localStorage.getItem('smarthome_token') || null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (token) {
      getCurrentUser()
        .then((res) => {
          if (res.data?.user) {
            setUser(res.data.user);
            localStorage.setItem('smarthome_user', JSON.stringify(res.data.user));
          }
        })
        .catch(() => {
          // Token is invalid or expired
          logout();
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, [token]);

  const login = async (email, password) => {
    setLoading(true);
    try {
      const res = await loginUser({ email, password });
      if (res.data?.success && res.data.token) {
        setUser(res.data.user);
        setToken(res.data.token);
        localStorage.setItem('smarthome_token', res.data.token);
        localStorage.setItem('smarthome_user', JSON.stringify(res.data.user));
        disconnectSocket();
        initSocket();
        return { success: true };
      }
      return { success: false, message: res.data?.message || 'Login failed' };
    } catch (err) {
      return { success: false, message: err.response?.data?.message || 'Login failed: check email or password.' };
    } finally {
      setLoading(false);
    }
  };

  const register = async (userData) => {
    setLoading(true);
    try {
      const res = await registerUser(userData);
      if (res.data?.success && res.data.token) {
        setUser(res.data.user);
        setToken(res.data.token);
        localStorage.setItem('smarthome_token', res.data.token);
        localStorage.setItem('smarthome_user', JSON.stringify(res.data.user));
        disconnectSocket();
        initSocket();
        return { success: true };
      }
      return { success: false, message: 'Registration failed' };
    } catch (err) {
      return { success: false, message: err.response?.data?.message || 'Registration failed' };
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('smarthome_token');
    localStorage.removeItem('smarthome_user');
    disconnectSocket();
  };

  const demoEmail = import.meta.env.VITE_DEMO_EMAIL || '';
  const demoPassword = import.meta.env.VITE_DEMO_PASSWORD || '';
  const hasDemoCredentials = Boolean(demoEmail && demoPassword);

  const demoLogin = async () => {
    if (!hasDemoCredentials) {
      return { success: false, message: 'Demo quick login is not configured.' };
    }
    return login(demoEmail, demoPassword);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: !!token && !!user,
        login,
        demoLogin,
        hasDemoCredentials,
        register,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
