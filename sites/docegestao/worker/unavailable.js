const unavailable = () => {
  throw Object.assign(
    new Error(
      'Este recurso ainda não está habilitado no teste em Sites. Use entrada manual ou o sistema local.',
    ),
    { status: 503 },
  );
};
export default unavailable;
export const cleanPortrait = unavailable,
  generatePortrait = unavailable,
  storePortrait = unavailable,
  recognizeLocal = unavailable,
  sendReset = unavailable;
export const localAvatarOrigin = () => '';
export const publicTip = async () => ({
  text: 'Confira as quantidades e o rendimento da receita antes de calcular o custo.',
  source: 'regra local',
});
