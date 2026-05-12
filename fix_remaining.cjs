const fs = require('fs');
const path = require('path');

const files = [
  'src/components/ProfileScreen.tsx',
  'src/components/ChatRoomScreen.tsx',
  'src/components/ThemeModal.tsx',
  'src/App.tsx',
  'src/index.css'
];

const replacements = [
  { regex: /text-rose-200/g, replacement: 'text-gray-200' },
  { regex: /bg-rose-400/g, replacement: 'bg-blue-400' },
  { regex: /text-rose-700/g, replacement: 'text-gray-700' },
  { regex: /bg-pink-[346]00/g, replacement: 'bg-gray-300' },
  { regex: /bg-pink-600/g, replacement: 'bg-blue-600' },
  { regex: /text-pink-900/g, replacement: 'text-gray-900' },
  { regex: /text-pink-100/g, replacement: 'text-gray-100' },
  { regex: /border-rose-300/g, replacement: 'border-gray-300' },
  { regex: /text-rose-50/g, replacement: 'text-gray-50' }
];

files.forEach(file => {
  if(!fs.existsSync(file)) return;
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
