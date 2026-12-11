import { localServer } from './local.js';

localServer().listen(3000,'127.0.0.1',()=>console.log('NotaFlow API em http://127.0.0.1:3000/api/docs'));
