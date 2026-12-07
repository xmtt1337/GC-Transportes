/**
 * Banco (Postgres/Neon): tabelas do XMTT Nutri, todas com prefixo nutri_.
 * Criadas na subida do servidor (idempotente).
 */
import pg from 'pg';

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS nutri_contas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  nome text NOT NULL,
  senha_hash text NOT NULL,
  criada_em timestamptz NOT NULL DEFAULT now(),
  atualizada_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nutri_sessoes (
  token_hash text PRIMARY KEY,
  conta_id uuid NOT NULL REFERENCES nutri_contas(id) ON DELETE CASCADE,
  aparelho text,
  criada_em timestamptz NOT NULL DEFAULT now(),
  usada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nutri_sessoes_conta ON nutri_sessoes(conta_id);

-- cadastro da pessoa: base do cálculo das metas
CREATE TABLE IF NOT EXISTS nutri_perfis (
  conta_id uuid PRIMARY KEY REFERENCES nutri_contas(id) ON DELETE CASCADE,
  sexo text NOT NULL CHECK (sexo IN ('m', 'f')),
  idade smallint NOT NULL CHECK (idade BETWEEN 16 AND 100),
  idade_em date NOT NULL,
  altura_cm numeric(5, 1) NOT NULL CHECK (altura_cm BETWEEN 120 AND 230),
  peso_kg numeric(5, 1) NOT NULL CHECK (peso_kg BETWEEN 30 AND 300),
  atividade text NOT NULL,
  objetivo text NOT NULL,
  ritmo text NOT NULL,
  refeicoes smallint,
  metas jsonb,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- código de 6 dígitos para redefinir a senha (só o hash)
CREATE TABLE IF NOT EXISTS nutri_codigos (
  conta_id uuid PRIMARY KEY REFERENCES nutri_contas(id) ON DELETE CASCADE,
  codigo_hash text NOT NULL,
  expira_em timestamptz NOT NULL,
  tentativas smallint NOT NULL DEFAULT 0
);

-- cópia do diário (JSON compactado com gzip), uma por conta
CREATE TABLE IF NOT EXISTS nutri_backups (
  conta_id uuid PRIMARY KEY REFERENCES nutri_contas(id) ON DELETE CASCADE,
  dados bytea NOT NULL,
  tamanho integer NOT NULL,
  versao_app text,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
`;

/**
 * Interface mínima usada pela API: query(sql, params) → { rows } e exec(sql).
 * Em produção é um Pool do pg; nos testes, o PGlite.
 */
export function bancoPg(url) {
  const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 });
  pool.on('error', (e) => console.error('banco:', e.message));
  return {
    query: (sql, params = []) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    fechar: () => pool.end(),
  };
}

export async function migrar(db) {
  await db.exec(SCHEMA);
}
