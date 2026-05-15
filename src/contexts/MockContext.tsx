import { createContext, useContext, useState, useCallback, ReactNode, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { User } from '../types';

type MockRole = 'admin' | 'user' | null;

interface MockContextType {
  isMockMode: boolean;
  mockRole: MockRole;
  mockUser: User | null;
  setMockRole: (role: MockRole) => void;
  switchToAdmin: () => void;
  switchToUser: () => void;
  exitMockMode: () => void;
}

const MockContext = createContext<MockContextType | undefined>(undefined);

// Mock users for demo mode
const mockAdminUser: User = {
  id: 'mock-admin-1',
  email: 'admin@demo.vibearena.com',
  username: 'DemoAdmin',
  displayName: 'Demo Administrator',
  role: 'admin',
  rating: 9999,
  contestsParticipated: 0,
  wins: 0,
  createdAt: new Date('2024-01-01'),
};

const mockContestantUser: User = {
  id: 'mock-user-1',
  email: 'contestant@demo.vibearena.com',
  username: 'DemoContestant',
  displayName: 'Demo Contestant',
  role: 'user',
  rating: 1850,
  contestsParticipated: 25,
  wins: 5,
  createdAt: new Date('2024-03-15'),
};

export function MockProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  
  // Check if we're in mock mode based on URL
  const isMockMode = location.pathname.startsWith('/mock');
  
  const [mockRole, setMockRoleState] = useState<MockRole>(() => {
    if (isMockMode) {
      const saved = sessionStorage.getItem('vibearena_mock_role');
      return (saved as MockRole) || 'user';
    }
    return null;
  });

  // Update mock role when entering/exiting mock mode
  useEffect(() => {
    if (isMockMode && !mockRole) {
      setMockRoleState('user');
      sessionStorage.setItem('vibearena_mock_role', 'user');
    } else if (!isMockMode) {
      setMockRoleState(null);
      sessionStorage.removeItem('vibearena_mock_role');
    }
  }, [isMockMode, mockRole]);

  const mockUser = mockRole === 'admin' ? mockAdminUser : mockRole === 'user' ? mockContestantUser : null;

  const setMockRole = useCallback((role: MockRole) => {
    setMockRoleState(role);
    if (role) {
      sessionStorage.setItem('vibearena_mock_role', role);
    } else {
      sessionStorage.removeItem('vibearena_mock_role');
    }
  }, []);

  const switchToAdmin = useCallback(() => {
    setMockRole('admin');
  }, [setMockRole]);

  const switchToUser = useCallback(() => {
    setMockRole('user');
  }, [setMockRole]);

  const exitMockMode = useCallback(() => {
    setMockRole(null);
    // Navigate to the same path without /mock prefix
    const newPath = location.pathname.replace(/^\/mock/, '') || '/';
    navigate(newPath);
  }, [setMockRole, location.pathname, navigate]);

  const value: MockContextType = {
    isMockMode,
    mockRole,
    mockUser,
    setMockRole,
    switchToAdmin,
    switchToUser,
    exitMockMode,
  };

  return (
    <MockContext.Provider value={value}>
      {children}
    </MockContext.Provider>
  );
}

export function useMock() {
  const context = useContext(MockContext);
  if (context === undefined) {
    throw new Error('useMock must be used within a MockProvider');
  }
  return context;
}
