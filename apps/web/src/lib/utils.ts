import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Función estándar en arquitecturas modernas (como shadcn/ui).
 * Permite combinar clases de Tailwind de forma condicional y segura,
 * resolviendo conflictos (ej. si pasas 'p-4' y 'p-2', se queda 'p-2').
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
