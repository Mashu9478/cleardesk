import '../public.css';
import { getContact } from '@/components/public/contact';
import { SiteFooter, SiteHeader } from '@/components/public/SiteChrome';

export const revalidate = 600;

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const contact = await getContact();
  return (
    <div className="site">
      <SiteHeader contact={contact} />
      <main>{children}</main>
      <SiteFooter contact={contact} />
    </div>
  );
}
