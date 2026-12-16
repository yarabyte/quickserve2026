import { MAX_MESSAGE_LENGTH, type ChatRole } from "@/lib/api/chat";

/**
 * Phrases à un toucher. Elles servent surtout au livreur, qui conduit : un
 * toucher plutôt qu'un clavier. Écrites à la première personne ou au vouvoiement.
 */
const REPLIES: Record<ChatRole, string[]> = {
  courier: [
    "J’arrive dans 5 minutes.",
    "Je suis devant.",
    "Je ne trouve pas l’adresse.",
    "Pouvez-vous venir à ma rencontre ?",
  ],
  client: [
    "Je descends.",
    "Appelez-moi en arrivant.",
    "Je suis à l’entrée.",
    "Merci, à tout de suite.",
  ],
};

export function quickReplies(role: ChatRole | null): string[] {
  return role ? REPLIES[role].filter((r) => [...r].length <= MAX_MESSAGE_LENGTH) : [];
}
