import { NavLink, Outlet } from 'react-router';
import { useAccount, useAuth } from '../auth/AuthContext';
import { Button } from './Button';
import { Logo } from './Logo';

const NAV = [
  { to: '/', label: 'Overview', end: true },
  { to: '/account', label: 'Account', end: false },
];

/** Header with navigation and the account menu, around every signed-in page. */
export function AppLayout() {
  const { logout } = useAuth();
  const { user, tenant } = useAccount();

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-8 px-4 sm:px-6">
          <Logo />
          <nav className="flex gap-1" aria-label="Main">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-md px-3 py-1.5 text-sm font-medium ${
                    isActive
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <div className="hidden text-right text-xs leading-tight sm:block">
              <div className="font-medium text-slate-900">{tenant.name}</div>
              <div className="text-slate-500">{user.email}</div>
            </div>
            <Button variant="secondary" onClick={() => void logout()}>
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
