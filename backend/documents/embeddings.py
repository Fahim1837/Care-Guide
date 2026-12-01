from itertools import batched
from math import hypot, isfinite

from django.conf import settings
from langchain_openai import OpenAIEmbeddings

from .extraction import chunk_spans


MODEL = "text-embedding-3-small"
DIMENSIONS = 256
INDEX_VERSION = f"{MODEL}:{DIMENSIONS}"
CHUNK_SIZE = 1600
BATCH_SIZE = 64


def embedding_client(timeout):
    return OpenAIEmbeddings(
        model=MODEL, dimensions=DIMENSIONS, api_key=settings.OPENAI_API_KEY, timeout=timeout,
        max_retries=0, chunk_size=BATCH_SIZE, check_embedding_ctx_length=False,
    )


def unit_vector(values):
    if not isinstance(values, list) or len(values) != DIMENSIONS:
        raise ValueError("The embedding service returned an invalid vector.")
    if any(not isinstance(value, (int, float)) or isinstance(value, bool) for value in values):
        raise ValueError("The embedding service returned a non-numeric vector.")
    norm = hypot(*values)
    if not norm or not isfinite(norm):
        raise ValueError("The embedding service returned an invalid vector.")
    return [value / norm for value in values]


def index_sources(sources):
    chunks = (
        (source, start, end)
        for source in sources
        for start, end in chunk_spans(source.text, CHUNK_SIZE)
        if source.text[start:end].strip()
    )
    client = embedding_client(timeout=15)
    for batch in batched(chunks, BATCH_SIZE):
        vectors = client.embed_documents([source.text[start:end] for source, start, end in batch])
        if not isinstance(vectors, list):
            raise ValueError("The embedding service returned an invalid batch.")
        for (source, start, end), vector in zip(batch, vectors, strict=True):
            source.embeddings.append({"start": start, "end": end, "vector": unit_vector(vector)})
            source.embedding_model = INDEX_VERSION


def embed_query(query):
    return unit_vector(embedding_client(timeout=3).embed_query(query))
