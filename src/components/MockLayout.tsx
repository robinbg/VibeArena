import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import MockModeSwitcher from './MockModeSwitcher';

export default function MockLayout() {
  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <Navbar isMockMode />
      <main>
        <Outlet />
      </main>
      <MockModeSwitcher />
    </div>
  );
}
