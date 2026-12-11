import { formatBogotaDate } from "@/shared/time";

export interface DailyTip {
  category: string;
  text: string;
}

const DAILY_TIPS: DailyTip[] = [
  {
    category: "Motivación",
    text: "Sueña sin miedos, entrena sin límites. El único entrenamiento malo es el que no se hace.",
  },
  {
    category: "Hidratación",
    text: "Toma agua antes, durante y después de entrenar. Una buena hidratación mejora tu fuerza y recuperación.",
  },
  {
    category: "Alimentación",
    text: "Incluye proteína en cada comida principal (huevo, pollo, pescado, carne o legumbres) para cuidar tu masa muscular.",
  },
  {
    category: "Constancia",
    text: "No necesitas hacerlo perfecto todos los días, solo necesitas no rendirte. ¡Hoy suma un entrenamiento más!",
  },
  {
    category: "Descanso",
    text: "Dormir entre 7 y 8 horas es parte del entrenamiento: ahí es donde tu cuerpo se recupera y crece más fuerte.",
  },
  {
    category: "Técnica",
    text: "Prioriza siempre la buena técnica antes de subir el peso. Entrenar con control evita lesiones y da mejores resultados.",
  },
  {
    category: "Energía",
    text: "Antes de entrenar, una fruta o un carbohidrato ligero te da energía limpia para rendir al máximo en clase.",
  },
  {
    category: "Mentalidad",
    text: "La disciplina te lleva a donde la motivación no alcanza. Reserva tu clase de hoy y cumple contigo.",
  },
  {
    category: "Nutrición",
    text: "Llena la mitad de tu plato con verduras de colores: aportan fibra, vitaminas y mejor digestión.",
  },
  {
    category: "Calentamiento",
    text: "Dedica 5 minutos a activar articulaciones antes de empezar fuerte. Tu cuerpo te lo agradecerá.",
  },
  {
    category: "Progreso",
    text: "Compárate solo con quien eras hace un mes. Cada repetición cuenta en CAFMP.",
  },
  {
    category: "Hábitos",
    text: "Evita entrenar en ayunas si sientes mareo; escucha a tu cuerpo y aliméntate bien después de la sesión.",
  },
];

/**
 * Picks a deterministic daily tip based on the current America/Bogota date.
 */
export function getTodayTip(nowMs = Date.now()): DailyTip {
  const dateStr = formatBogotaDate(nowMs);
  const [y, m, d] = dateStr.split("-").map(Number);
  const daySeed = y * 366 + m * 31 + d;
  return DAILY_TIPS[daySeed % DAILY_TIPS.length];
}
