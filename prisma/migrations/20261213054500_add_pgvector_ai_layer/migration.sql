-- Enable pgvector extension on Neon PostgreSQL
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable: KnowledgeChunk (pgvector RAG store)
CREATE TABLE IF NOT EXISTS "KnowledgeChunk" (
    "id" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL DEFAULT 0,
    "courseId" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'STUDENT',
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" vector(1536),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AiUsageLog (rate limiting & admin analytics)
CREATE TABLE IF NOT EXISTS "AiUsageLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "portal" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsageLog_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS "KnowledgeChunk_sourceType_sourceId_chunkIndex_key"
    ON "KnowledgeChunk"("sourceType", "sourceId", "chunkIndex");

CREATE INDEX IF NOT EXISTS "KnowledgeChunk_courseId_visibility_idx"
    ON "KnowledgeChunk"("courseId", "visibility");

CREATE INDEX IF NOT EXISTS "KnowledgeChunk_sourceType_sourceId_idx"
    ON "KnowledgeChunk"("sourceType", "sourceId");

-- HNSW cosine similarity index for fast pgvector RAG retrieval
CREATE INDEX IF NOT EXISTS "KnowledgeChunk_embedding_hnsw_idx"
    ON "KnowledgeChunk" USING hnsw ("embedding" vector_cosine_ops);

CREATE INDEX IF NOT EXISTS "AiUsageLog_userId_createdAt_idx"
    ON "AiUsageLog"("userId", "createdAt");

CREATE INDEX IF NOT EXISTS "AiUsageLog_portal_createdAt_idx"
    ON "AiUsageLog"("portal", "createdAt");
