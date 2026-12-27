import {
  Calendar,
  ChartColumnIncreasing,
  ChevronRight,
  Clock,
  Download,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Smartphone,
  Trash2,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type IconName =
  | 'calendar'
  | 'clock'
  | 'download'
  | 'eye'
  | 'eyeOff'
  | 'logout'
  | 'plus'
  | 'refresh'
  | 'trash'
  | 'user'
  | 'users'
  | 'edit'
  | 'key'
  | 'fingerprint'
  | 'phone'
  | 'chart'
  | 'chevron-right'
  | 'save';

export type IconProps = {
  name: IconName;
  className?: string;
};

const iconComponents: Record<IconName, LucideIcon> = {
  calendar: Calendar,
  clock: Clock,
  download: Download,
  eye: Eye,
  eyeOff: EyeOff,
  logout: LogOut,
  plus: Plus,
  refresh: RefreshCw,
  trash: Trash2,
  user: User,
  users: Users,
  edit: Pencil,
  key: KeyRound,
  fingerprint: Fingerprint,
  phone: Smartphone,
  chart: ChartColumnIncreasing,
  'chevron-right': ChevronRight,
  save: Save,
};

export function Icon({ name, className = '' }: IconProps) {
  const IconComponent = iconComponents[name];
  return <IconComponent className={className} aria-hidden={true} />;
}
