const fs = require('fs');
const path = require('path');

const walkSync = (dir, filelist = []) => {
  fs.readdirSync(dir).forEach(file => {
    filelist = fs.statSync(path.join(dir, file)).isDirectory()
      ? walkSync(path.join(dir, file), filelist)
      : filelist.concat(path.join(dir, file));
  });
  return filelist;
}

const files = walkSync('./src').filter(f => f.endsWith('.tsx') || f.endsWith('.ts') || f.endsWith('.css'));

const replacements = [
  // backgrounds
  { regex: /bg-rose-50/g, replacement: 'bg-gray-50' },
  { regex: /bg-\[\#1a0b16\]/g, replacement: 'bg-black' },
  { regex: /bg-\[\#2d1b28\]/g, replacement: 'bg-zinc-900' },
  { regex: /bg-rose-500/g, replacement: 'bg-blue-500' },
  { regex: /bg-rose-600/g, replacement: 'bg-blue-600' },
  { regex: /bg-rose-100/g, replacement: 'bg-gray-100' },
  { regex: /bg-rose-[23]00/g, replacement: 'bg-gray-200' },

  // text
  { regex: /text-rose-900/g, replacement: 'text-gray-900' },
  { regex: /text-rose-100/g, replacement: 'text-zinc-100' },
  { regex: /text-rose-600/g, replacement: 'text-blue-600' },
  { regex: /text-rose-500/g, replacement: 'text-blue-500' },
  { regex: /text-rose-400/g, replacement: 'text-blue-400' },
  { regex: /text-rose-300/g, replacement: 'text-gray-400' },
  { regex: /text-rose-800/g, replacement: 'text-gray-800' },
  { regex: /text-pink-400/g, replacement: 'text-red-500' },
  { regex: /text-pink-500/g, replacement: 'text-red-500' },
  
  // borders
  { regex: /border-rose-100/g, replacement: 'border-gray-200' },
  { regex: /border-rose-200/g, replacement: 'border-gray-200' },
  { regex: /border-rose-900\/30/g, replacement: 'border-zinc-800/50' },
  { regex: /border-rose-900\/50/g, replacement: 'border-zinc-800/50' },
  { regex: /border-rose-500/g, replacement: 'border-blue-500' },
  { regex: /border-rose-600/g, replacement: 'border-blue-600' },
  { regex: /border-t-rose-600/g, replacement: 'border-t-blue-600' },
  { regex: /border-rose-400/g, replacement: 'border-blue-400' },
  { regex: /border-t-rose-400/g, replacement: 'border-t-blue-400' },
  { regex: /border-rose-50/g, replacement: 'border-gray-50' },

  // hovers and rings
  { regex: /hover:text-rose-[456]00/g, replacement: 'hover:text-blue-500' },
  { regex: /hover:text-rose-800/g, replacement: 'hover:text-blue-800' },
  { regex: /ring-rose-400/g, replacement: 'ring-blue-400' },
  { regex: /ring-rose-500/g, replacement: 'ring-blue-500' },
  { regex: /hover:bg-rose-600/g, replacement: 'hover:bg-blue-600' },
  { regex: /hover:border-rose-100/g, replacement: 'hover:border-gray-200' },
  { regex: /placeholder-rose-400/g, replacement: 'placeholder-gray-400' },
  { regex: /placeholder-rose-[35]00/g, replacement: 'placeholder-zinc-500' },
  { regex: /placeholder-rose-[7]00/g, replacement: 'placeholder-zinc-500' },

  // gradients
  { regex: /from-pink-500/g, replacement: 'from-blue-500' },
  { regex: /via-rose-400/g, replacement: 'via-blue-400' },
  { regex: /to-rose-400/g, replacement: 'to-indigo-400' },
  { regex: /to-rose-500/g, replacement: 'to-indigo-500' },
  { regex: /to-rose-600/g, replacement: 'to-indigo-600' },
  { regex: /hover:from-pink-600/g, replacement: 'hover:from-blue-600' },
  
  // Custom font/text themes
  { regex: /font-cursive/g, replacement: 'font-sans' },
  { regex: /font-serif/g, replacement: 'font-sans' },
  { regex: /Hidden Love/g, replacement: 'Chat App' },
  { regex: /Love Letters/g, replacement: 'Messages' },
  { regex: /Love Theme/g, replacement: 'Custom Theme' },
  { regex: /Hidden Love AI/g, replacement: 'Chat App AI' },
];

files.forEach(file => {
  let content = fs.readFileSync(file, 'utf8');
  let newContent = content;
  
  replacements.forEach(({regex, replacement}) => {
    newContent = newContent.replace(regex, replacement);
  });
  
  if (content !== newContent) {
    fs.writeFileSync(file, newContent, 'utf8');
    console.log(`Updated ${file}`);
  }
});
