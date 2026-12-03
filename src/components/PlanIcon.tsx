/** M06.5: icono del plan en el listado, elegido por su nombre (lib/plan-icon.ts). Mismo círculo que en Finanzas. */
import {
  Baby, Beer, Bike, Bitcoin, Briefcase, Car, Dumbbell, Gift, GraduationCap, Heart, HeartPulse, Home, Landmark, Laptop, Layers, Music, PartyPopper,
  PawPrint, PiggyBank, Plane, Shield, ShoppingBag, ShoppingCart, Snowflake, Sofa, Sun, Tent, Ticket, TrendingUp, Users, Utensils, Watch, Wrench, type LucideIcon,
} from 'lucide-react';
import { planIconKey, type PlanIconKey } from '@/lib/plan-icon';

const ICONS: Record<PlanIconKey, LucideIcon> = {
  plane: Plane, home: Home, food: Utensils, drink: Beer, car: Car, bike: Bike, party: PartyPopper, gift: Gift, heart: Heart, baby: Baby, pet: PawPrint,
  study: GraduationCap, health: HeartPulse, sport: Dumbbell, music: Music, ticket: Ticket, tech: Laptop, watch: Watch, sofa: Sofa, tools: Wrench,
  work: Briefcase, sun: Sun, snow: Snowflake, tent: Tent, shield: Shield, bitcoin: Bitcoin, invest: TrendingUp, bank: Landmark, cart: ShoppingCart,
  piggy: PiggyBank, bag: ShoppingBag, layers: Layers, users: Users,
};

export function PlanIcon({ plan, tandas = false }: { plan: { name?: string; kind?: string }; tandas?: boolean }) {
  const Icon = ICONS[planIconKey({ ...plan, tandas })] || PiggyBank;
  return (
    <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-900/[0.06] text-slate-700 dark:bg-white/[0.1] dark:text-slate-200">
      <Icon size={16} strokeWidth={1.8} />
    </span>
  );
}
