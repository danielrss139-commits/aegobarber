/* AEGO Barber · Worker de lembretes (Pages não tem cron).
   A cada 5 min: horários que começam em 25–35 min, não cancelados, ainda sem lembrete, de cliente com notificação ligada
   -> manda "Seu horário na <loja> é às HH:MM", marca agendamentos.lembrete_enviado e apaga inscrições vencidas (404/410).
   Usa o MESMO banco D1 (aegobarber-db) e o mesmo código de push do site (server/push.js). */
import { enviarLembretes } from '../../server/push.js';

export default {
  async scheduled(evento, env, ctx) {
    const r = await enviarLembretes(env, evento.scheduledTime || Date.now());
    console.log('[lembretes]', JSON.stringify(r));
  },
  async fetch() { return new Response('ok', { status: 200, headers: { 'Content-Type': 'text/plain' } }); }
};
