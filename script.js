const fs = require('fs');

const filePath = 'c:\\Users\\David Vu\\Documents\\BACKUP_HOST\\ktct\\sinh-ly-2-quiz\\data\\generated\\tim-part-2.json';
const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

data.questions.forEach((q, index) => {
    q.id = `tim-q${index + 1}`;
    q.ordinal = index + 1;
});

fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
console.log('Done re-numbering');
