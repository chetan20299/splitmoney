import pkg from '../../package.json';

/** Single source of truth for branding & ownership. */
export const BRAND = {
  name: 'SplitMoney',
  tagline: 'Split Expenses. Track Everything. Stay Balanced.',
  description: 'SplitMoney keeps shared money simple. Split bills in groups (trips, flatmates, office, family), track money you lend or borrow with anyone, settle up with the fewest payments, add interest when you want, remind people on WhatsApp and share clean PDF reports. It works fully offline and your data never leaves your device.',
  createdBy: 'Chetan Punani',
  email: 'chetanpunani@gmail.com',
  version: pkg.version,
};
/** Opens the mail app with a feedback email to the developer. */
export const feedbackUrl = () => `mailto:${BRAND.email}?subject=${encodeURIComponent(`${BRAND.name} feedback (v${BRAND.version})`)}`;
