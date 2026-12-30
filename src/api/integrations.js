// base44 integrations removed — use Claude API or Supabase Edge Functions
export const Core = {
  InvokeLLM: () => Promise.reject(new Error('InvokeLLM not available')),
  SendEmail: () => Promise.reject(new Error('SendEmail not available')),
};
export const InvokeLLM = Core.InvokeLLM;
export const SendEmail = Core.SendEmail;
