import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import argparse,os
p=argparse.ArgumentParser();p.add_argument('--host',default='127.0.0.1');p.add_argument('--port',type=int,default=3000);p.add_argument('--strictPort',action='store_true');a=p.parse_args();os.environ['FLUXERA_DEMO']='1';os.environ['COOKIE_SECURE']='0';import uvicorn
uvicorn.run('backend.main:app',host=a.host,port=a.port)
