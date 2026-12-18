'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/portal', label: 'Overview' },
  { href: '/portal/tasks', label: 'Tasks' },
  { href: '/portal/documents', label: 'Documents' },
  { href: '/portal/reports', label: 'Reports' },
];

export default function PortalNav({ pending }: { pending: number }) {
  const path = usePathname();
  return (
    <nav>
      {ITEMS.map((i) => {
        const active = i.href === '/portal' ? path === '/portal' : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={active ? 'active' : ''}>
            <span>{i.label}</span>
            {i.href === '/portal/tasks' && pending ? <span className="count">{pending}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
