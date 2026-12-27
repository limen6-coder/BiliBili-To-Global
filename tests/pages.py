"""Extract public card and filter test cases locally, without running archived scripts."""
from html.parser import HTMLParser
from pathlib import Path
import json,re,sys
class Snapshot(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack=[]
        self.rows=[]
    def handle_starttag(self,t,a):
        if t not in 'br img meta link input source hr wbr area embed param track col base'.split():
            self.stack.append((t,dict(a).get('class') or '',(dict(a).get('href') or '').split('?')[0][:70]))
    def handle_endtag(self,t):
        for i in range(len(self.stack)-1,-1,-1):
            if self.stack[i][0]==t:
                del self.stack[i:]
                break
    def handle_data(self,d):
        d=d.strip()
        if not self.stack or self.stack[-1][0] in ('style','script','title','noscript') or not re.search('[一-鿿]',d) or len(d)>180:return
        self.rows.append([d,self.stack[-6:]])
for path in sorted(Path(sys.argv[1]).glob('*.html')):
    s=path.read_text()
    url=re.search(r'url: https?://([^ ?\n]+)',s[:2000])
    if not url:raise ValueError(path.name)
    p=Snapshot()
    p.feed(s)
    print(json.dumps([url[1],p.rows],ensure_ascii=False))
