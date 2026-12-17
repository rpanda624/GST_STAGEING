export interface NavItem {
  id: string;
  label: string;
  href?: string;
  icon?: string;
  badge?: { label: string; color: 'error' | 'info' | 'primary' | 'success' | 'warning' };
  external?: boolean;
  disabled?: boolean;
  exactMatch?: boolean;
  activeUrl?: string;
  children?: NavItem[];
}

export interface NavSection {
  sectionTitle?: string;
  items: NavItem[];
}

export const VERTICAL_NAV_DATA: NavSection[] = [
  {
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: 'ri-home-smile-line',
        href: '/dashboard',
      },
    ],
  },
  {
    sectionTitle: 'Payments',
    items: [
      {
        id: 'payment-details',
        label: 'Payment Details',
        icon: 'ri-table-alt-line',
        href: '/payment-details',
      },
    ],
  },
];

export interface ShortcutItem {
  url: string;
  icon: string;
  title: string;
  subtitle: string;
}

export const SHORTCUTS_DATA: ShortcutItem[] = [
  { url: '/apps/calendar', icon: 'ri-calendar-line', title: 'Calendar', subtitle: 'Appointments' },
  { url: '/apps/invoice/list', icon: 'ri-file-list-3-line', title: 'Invoice App', subtitle: 'Manage Accounts' },
  { url: '/apps/user/list', icon: 'ri-user-3-line', title: 'Users', subtitle: 'Manage Users' },
  { url: '/apps/roles', icon: 'ri-computer-line', title: 'Role Management', subtitle: 'Permissions' },
  { url: '/dashboard', icon: 'ri-pie-chart-2-line', title: 'Dashboard', subtitle: 'User Dashboard' },
  { url: '/pages/account-settings', icon: 'ri-settings-4-line', title: 'Settings', subtitle: 'Account Settings' },
];

export interface NotificationItem {
  id: string;
  avatarText?: string;
  avatarIcon?: string;
  avatarColor?: 'primary' | 'secondary' | 'error' | 'warning' | 'info' | 'success';
  title: string;
  subtitle: string;
  time: string;
  read: boolean;
}

export const NOTIFICATIONS_DATA: NotificationItem[] = [
  {
    id: 'n1',
    avatarText: 'FL',
    avatarColor: 'primary',
    title: 'Congratulations Flora 🎉',
    subtitle: 'Won the monthly bestseller gold badge',
    time: '1h ago',
    read: false,
  },
  {
    id: 'n2',
    avatarText: 'CB',
    avatarColor: 'info',
    title: 'Cecilia Becker',
    subtitle: 'Accepted your connection',
    time: '12h ago',
    read: false,
  },
  {
    id: 'n3',
    avatarText: 'BW',
    avatarColor: 'warning',
    title: 'Bernard Woods',
    subtitle: 'You have new message from Bernard Woods',
    time: 'May 18, 8:26 AM',
    read: true,
  },
  {
    id: 'n4',
    avatarIcon: 'ri-bar-chart-line',
    avatarColor: 'info',
    title: 'Monthly report generated',
    subtitle: 'July month financial report is generated',
    time: 'Apr 24, 10:30 AM',
    read: true,
  },
  {
    id: 'n5',
    avatarText: 'MG',
    avatarColor: 'success',
    title: 'Application has been approved 🚀',
    subtitle: 'Your Meta Gadgets project application has been approved.',
    time: 'Feb 17, 12:17 PM',
    read: true,
  },
  {
    id: 'n6',
    avatarIcon: 'ri-mail-line',
    avatarColor: 'error',
    title: 'New message from Harry',
    subtitle: 'You have new message from Harry',
    time: 'Jan 6, 1:48 PM',
    read: true,
  },
];

export interface SearchSection {
  title: string;
  items: { id: string; name: string; url: string; icon: string; external?: boolean }[];
}

export const POPULAR_SEARCH_SECTIONS = [
  {
    sectionLabel: 'Navigation',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: 'ri-home-smile-line' },
      { label: 'Payment Details', href: '/payment-details', icon: 'ri-table-alt-line' },
    ],
  },
];

export const SEARCH_ITEMS: SearchSection[] = [
  {
    title: 'Dashboard',
    items: [
      { id: '1', name: 'Dashboard', url: '/dashboard', icon: 'ri-home-smile-line' },
    ],
  },
  {
    title: 'Payments',
    items: [
      { id: '73', name: 'Payment Details', url: '/payment-details', icon: 'ri-table-alt-line' },
    ],
  },
];
