import { DEFAULTS, getSettings } from '@/lib/settings';
import { waLink } from '@/lib/format';

export type ContactInfo = {
  businessName: string;
  tagline: string;
  whatsapp: string;
  whatsappDisplay: string;
  whatsappUrl: string;
  email: string;
};

/** Format +923054494946 as +92 305 4494946; other numbers are shown as stored. */
export function displayPhone(p: string) {
  const d = p.replace(/[^\d]/g, '');
  if (d.startsWith('92') && d.length === 12) return `+92 ${d.slice(2, 5)} ${d.slice(5)}`;
  return p.startsWith('+') ? p : `+${d}`;
}

/** Public contact details from settings, falling back to defaults if the database is unreachable. */
export async function getContact(): Promise<ContactInfo> {
  let s: { business_name: string; tagline: string; whatsapp: string; gmail_address: string } = DEFAULTS;
  try {
    s = await getSettings();
  } catch {
    /* use defaults */
  }
  const whatsapp = s.whatsapp || DEFAULTS.whatsapp;
  return {
    businessName: s.business_name || DEFAULTS.business_name,
    tagline: s.tagline || DEFAULTS.tagline,
    whatsapp,
    whatsappDisplay: displayPhone(whatsapp),
    whatsappUrl: waLink(whatsapp, "Hi Hamas, I found ClearDesk and I'd like to know more about handing over my paperwork."),
    email: s.gmail_address || DEFAULTS.gmail_address,
  };
}
