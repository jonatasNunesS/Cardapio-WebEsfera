# Runbook: administradores da plataforma

Como criar o primeiro admin, o que fazer quando um admin perde o celular e
como trocar a chave que cifra o segredo TOTP. Decisões no ADR 0008.

## Criar um administrador

Roda com a credencial das migrações, nunca com a da API.

1. Com o `.env` do ambiente (ou `URL_BANCO_MIGRACAO` apontando para o banco):

   ```sh
   pnpm admin:criar --email pessoa@webesfera.com.br --nome "Nome" --papel dono_plataforma
   ```

   Papéis: `suporte`, `financeiro` e `dono_plataforma` (padrão).

2. O comando mostra a senha temporária uma vez só. Entregue por um canal
   diferente do e-mail (por exemplo, pessoalmente ou pelo gerenciador de
   senhas da equipe).
3. No primeiro acesso, a pessoa entra com a senha temporária, cadastra o
   aplicativo autenticador, digita o primeiro código, escolhe a senha
   definitiva e guarda os 10 códigos de recuperação.

Se o e-mail já existe, o comando não altera nada.

## Admin perdeu o celular

- Com um código de recuperação: entra normalmente, digitando o código no
  lugar do de 6 dígitos. Cada código vale uma vez.
- Sem códigos: rode o script de emergência, numa máquina com acesso direto ao
  banco e com a credencial das migrações em `URL_BANCO_MIGRACAO` (nunca
  coloque a credencial no repositório nem no chat):

  ```sh
  pnpm admin:zerar-segundo-fator --email pessoa@webesfera.com.br \
    --motivo "Perdeu o celular" --responsavel "Seu nome"
  ```

  O script chama `app.zerar_segundo_fator_admin`, que numa só transação:
  - apaga o segredo TOTP e os códigos de recuperação;
  - troca a senha por uma temporária e exige a troca no próximo acesso;
  - revoga todas as sessões do admin;
  - grava na auditoria `admin.segundo_fator.zerar`, com o motivo e o
    responsável.

  A senha temporária aparece uma vez no terminal; passe-a à pessoa por um
  canal separado do e-mail. Se o e-mail não existir ou o admin estiver
  inativo, nada é alterado. Decisão no ADR 0020.

  A pessoa refaz o primeiro acesso.

## Suspeita de senha de admin vazada

Rode o script de "Admin perdeu o celular": ele troca a senha e revoga as
sessões. Ele também zera o segredo TOTP, e a pessoa cadastra o segundo fator
de novo no próximo acesso. Depois, leia o alerta 8 do
[runbook do Sentry](sentry-alertas.md).

## Trocar a chave `CHAVE_CIFRA_TOTP`

A chave cifra o segredo TOTP de todos os admins. Trocar a variável sem migrar
os segredos deixa todos sem conseguir entrar (`SEGREDO_DECIFRAR_FALHOU`).

Enquanto não existe a rotação automática (ADR 0008), a troca é:

1. Gerar a chave nova:
   `node -e "console.log(crypto.randomBytes(32).toString('base64'))"`.
2. Zerar o segundo fator de todos os admins (consulta acima, para cada um).
3. Trocar a variável no ambiente e reiniciar a API.
4. Cada admin refaz o primeiro acesso.

Troque a chave se ela vazar ou se alguém com acesso a ela sair da equipe.
