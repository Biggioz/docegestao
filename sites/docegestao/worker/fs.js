export const mkdir = async () => {},
  writeFile = async () => {
    throw Object.assign(new Error('Upload ainda indisponível neste teste.'), { status: 503 });
  },
  readFile = async () => {
    throw Object.assign(new Error('Arquivo não encontrado.'), { status: 404 });
  };
export default { mkdir, writeFile, readFile };
