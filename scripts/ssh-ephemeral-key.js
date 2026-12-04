'use strict';
// ssh2 1.17.0 strips every leading zero from the Ed25519 public BIT STRING,
// instead of just the ASN.1 unused-bits byte. About 1/256 generated keys can
// therefore be malformed. Validate a fresh, memory-only key before offering it;
// never relax verification of the remote host to work around this local issue.
function generateEphemeralKey(utils=require('ssh2').utils){
  for(let attempt=0;attempt<8;attempt++){
    const keys=utils.generateKeyPairSync('ed25519'),parsed=utils.parseKey(keys.private);
    if(!(parsed instanceof Error)&&parsed?.type==='ssh-ed25519')return keys;
  }
  throw Object.assign(Error('Не удалось создать корректный временный SSH-ключ.'),{code:'SSH_KEYGEN'});
}
module.exports={generateEphemeralKey};
