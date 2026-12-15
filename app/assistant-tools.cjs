
const fs = require('node:fs/promises');
const path = require('node:path');
function makeTools(app, shell) {
  const roots = [...new Set(['desktop','documents','downloads'].map(key => app.getPath(key)))];
  const within = (root, file) => {
    const relative = path.relative(root,file);
    return !path.isAbsolute(relative) && (relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep));
  };
  async function find(query) {
    const needle = query.toLowerCase().trim();
    const queue = roots.map(root => ({ root, distance: 0 }));
    const results = [];
    const end = Date.now() + 1700;
    for (let index = 0; index < queue.length && index < 1400 && Date.now() < end && results.length < 6; index++) {
      const { root, distance } = queue[index];
      const entries = await fs.readdir(root,{ withFileTypes:true }).catch(() => []);
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.isSymbolicLink() || /^(node_modules|appdata)$/i.test(entry.name)) continue;
        const full = path.join(root,entry.name);
        if (entry.isFile() && entry.name.toLowerCase().includes(needle)) results.push(full);
        if (entry.isDirectory() && distance < 5) queue.push({ root:full, distance:distance+1 });
        if (results.length >= 6) break;
      }
    }
    return results;
  }
  async function handle(text) {
    let match = text.match(/^\s*(?:найди|поищи)\s+(?:файл|файлы)\s+(.+?)\s*$/iu);
    if (match) {
      const files = await find(match[1].replace(/^["«]|["»]$/g,''));
      if (files.length === 1) shell.showItemInFolder(files[0]);
      return files.length ? files.join('\n') : 'Не нашла за быстрый поиск по рабочему столу, документам и загрузкам.';
    }
    match = text.match(/^\s*создай\s+(?:текстовый\s+)?файл\s+["«]([^"»]+)["»](?:\s*:\s*([\s\S]*))?$/iu);
    if (match) {
      const name = match[1];
      if (!/^[\p{L}\p{N} _.-]{1,100}\.(txt|md|csv)$/iu.test(name)) return 'Укажи простое имя с расширением .txt, .md или .csv.';
      const file = path.join(roots[0],name);
      try { await fs.writeFile(file, match[2] || '',{ flag:'wx',encoding:'utf8' }); }
      catch (error) { if (error.code === 'EEXIST') return 'Файл с таким именем уже есть.'; throw error; }
      shell.showItemInFolder(file);
      return 'Создала ' + name + ' на рабочем столе.';
    }
    match = text.match(/^\s*перенеси\s+файл\s+["«]([^"»]+)["»]\s+в\s+["«]([^"»]+)["»]\s*$/iu);
    if (match) {
      const source = await fs.realpath(match[1]);
      const directory = await fs.realpath(match[2]);
      const realRoots = await Promise.all(roots.map(root => fs.realpath(root).catch(() => root)));
      if (!realRoots.some(root => within(root,source)) || !realRoots.some(root => within(root,directory))) return 'Могу переносить между рабочим столом, документами и загрузками.';
      if (!(await fs.stat(source)).isFile() || !(await fs.stat(directory)).isDirectory()) return 'Нужны путь к файлу и существующая папка.';
      const target = path.join(directory,path.basename(source));
      if (target.toLowerCase() === source.toLowerCase()) return 'Файл уже в этой папке.';
      try { await fs.link(source,target); }
      catch (error) {
        if (error.code === 'EEXIST') return 'В папке уже есть такой файл.';
        if (error.code === 'EXDEV') return 'Перенос между этими дисками требует копирования.';
        throw error;
      }
      try { await fs.unlink(source); }
      catch { return 'Копия доступна в новой папке, исходный файл остался на месте.'; }
      shell.showItemInFolder(target);
      return 'Перенесла в ' + directory;
    }
    match = text.match(/^\s*(?:найди|поищи)\s+(?:в интернете|в сети)\s+(.+)$/iu);
    if (match) {
      await shell.openExternal('https://www.google.com/search?q=' + encodeURIComponent(match[1]));
      return 'Открыла поиск по запросу «' + match[1] + '».';
    }
    return null;
  }
  return { handle, find };
}
module.exports = { makeTools };
