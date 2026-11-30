import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useCombobox } from "downshift";
import { speciesApi, spotsApi } from "../api/species";
import { adminApi } from "../api/admin";
import { useAuth } from "../context/AuthContext";
import { SpotForm } from "../components/SpotForm";
import { catchesApi } from "../api/catches";
import { ApiError } from "../api/client";
import { useUnidades } from "../units";
import { Icone } from "../components/Icone";
import { PhotoPicker, fotosExistentes, type FotoItem } from "../components/PhotoPicker";
import type { Catch, CatchInput, FishSpecies, FishingSpot, OutOfRangeDetail } from "../types";
import "./LogCatchPage.css";

/**
 * Formulário de registro de uma captura.
 *
 * A espécie é escolhida num combobox com busca (`CampoEspecie`, abaixo). Era
 * um <input list> + <datalist>, mas a lista do datalist é desenhada pelo
 * navegador e nenhum CSS a alcança — no tema retrô ficava a única peça com
 * cara de sistema. O comportamento (papéis ARIA, setas, Enter, Esc, Tab, foco)
 * vem do `useCombobox` do Downshift; a marcação e o estilo são nossos. Como
 * `fish_species.name` é UNIQUE, dá para voltar do nome digitado para o id com
 * segurança — digitar o nome inteiro, sem escolher na lista, também vale.
 *
 * O pesqueiro é outro combobox (`CampoPesqueiro`), com o mesmo Downshift.
 * Escolher da lista liga a captura ao pesqueiro do catálogo (a região vem
 * dele); o que for digitado sem escolher é "outro lugar": vira o nome do local
 * (`spotName`), e a cidade/região é digitada logo abaixo. O admin cadastra,
 * edita e desativa pesqueiros dali mesmo, sem área de admin (`SpotForm`).
 *
 * Medida fora da faixa (RGN-08 / REQ-24): quem decide é a API. Se ela
 * responder 422 OUT_OF_RANGE, a tela guarda o que tentou enviar, abre a
 * confirmação e, se o usuário confirmar, reenvia o MESMO corpo com
 * `confirmOutOfRange: true` — a captura entra sinalizada para revisão.
 *
 * Edição (/capturas/:id/editar): o mesmo formulário, preenchido com a captura.
 * Salvar manda PUT com tudo; a API confere que é o autor (RGN-09) e refaz o
 * RGN-08 com os valores finais — corrigir um peso digitado errado para dentro
 * da faixa tira a sinalização de revisão. Excluir mora aqui, embaixo, como
 * ação secundária e destrutiva.
 */

/** Data (hoje, por padrão) no formato que o <input type="date"> espera (aaaa-mm-dd). */
function hoje(agora = new Date()) {
  // toISOString() converteria para UTC e, de madrugada, cairia no dia anterior.
  return [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, "0"),
    String(agora.getDate()).padStart(2, "0"),
  ].join("-");
}

/** Tira caixa e acento para comparar o que foi digitado com o nome do catálogo. */
function normalizar(texto: string) {
  return texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

type Campo = "especie" | "weight" | "length" | "caughtAt" | "fotos";
type Erros = Partial<Record<Campo, string>>;

/** Tentativa recusada por medida fora da faixa, à espera da confirmação. */
interface ForaDaFaixa {
  corpo: CatchInput;
  especie: FishSpecies;
  detalhes: OutOfRangeDetail[];
}

export function LogCatchPage() {
  // Com id na rota, é edição de uma captura do próprio usuário.
  const { id } = useParams<{ id: string }>();
  const editando = Boolean(id);
  const [original, setOriginal] = useState<Catch | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [especies, setEspecies] = useState<FishSpecies[]>([]);
  const [pesqueiros, setPesqueiros] = useState<FishingSpot[]>([]);
  const [carregando, setCarregando] = useState(true);

  const [nomeEspecie, setNomeEspecie] = useState("");
  const [weight, setWeight] = useState("");
  const [length, setLength] = useState("");
  // "" = nenhum pesqueiro do catálogo: o usuário digita local e região.
  const [spotId, setSpotId] = useState("");
  const [spotName, setSpotName] = useState("");
  const [region, setRegion] = useState("");
  const [caughtAt, setCaughtAt] = useState(hoje);
  const [fotos, setFotos] = useState<FotoItem[]>([]);
  // O erro das fotos ("aguarde o envio", "alguma falhou") fica velho assim
  // que a lista muda — senão continuaria vermelho depois do reenvio dar certo.
  const atualizarFotos: typeof setFotos = (mudanca) => {
    setFotos(mudanca);
    setErros((atuais) => (atuais.fotos ? { ...atuais, fotos: undefined } : atuais));
  };
  const [notes, setNotes] = useState("");
  // Coordenada exata, opcional (RGN-13: os outros só a veem se o autor ligar
  // "compartilhar localização exata"; senão veem só a região).
  const [coordenada, setCoordenada] = useState<{ latitude: number; longitude: number } | null>(null);
  const [localizando, setLocalizando] = useState(false);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  function usarMinhaLocalizacao() {
    if (!navigator.geolocation) {
      setErroLocal("Este navegador não informa a localização");
      return;
    }
    setLocalizando(true);
    setErroLocal(null);
    navigator.geolocation.getCurrentPosition(
      (posicao) => {
        setCoordenada({
          latitude: Number(posicao.coords.latitude.toFixed(6)),
          longitude: Number(posicao.coords.longitude.toFixed(6)),
        });
        setLocalizando(false);
      },
      () => {
        setErroLocal("Não foi possível obter a localização (permissão negada?)");
        setLocalizando(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [foraDaFaixa, setForaDaFaixa] = useState<ForaDaFaixa | null>(null);
  const navigate = useNavigate();
  const unidades = useUnidades();
  const { user } = useAuth();
  const ehAdmin = user?.role === "admin";
  // Pesqueiro: diálogo do admin e a "versão" que remonta o combobox depois de
  // criar/editar/desativar (ele guarda a escolha dentro do Downshift).
  const [formPesqueiro, setFormPesqueiro] = useState<"novo" | "editar" | null>(null);
  const [versaoPesqueiro, setVersaoPesqueiro] = useState(0);
  const [erroAdmin, setErroAdmin] = useState<string | null>(null);

  useEffect(() => {
    // Na edição, a captura vem do histórico do próprio usuário: se não estiver
    // lá, ou não existe ou é de outra pessoa (RGN-09) — e a API recusaria.
    // O admin vê também os pesqueiros desativados, para poder reativá-los.
    Promise.all([
      speciesApi.list(),
      ehAdmin ? adminApi.listSpots() : spotsApi.list(),
      editando ? catchesApi.list() : Promise.resolve(null),
    ])
      .then(([especies, pesqueiros, minhas]) => {
        setEspecies(especies);
        setPesqueiros(pesqueiros);
        if (!minhas) return;
        const captura = minhas.find((c) => c.id === id);
        if (!captura) {
          setErroGeral("Captura não encontrada. Só quem registrou pode editar.");
          return;
        }
        setOriginal(captura);
        setNomeEspecie(captura.species.name);
        // A API fala kg e cm; o formulário, a unidade do usuário.
        setWeight(String(Number(unidades.pesoDe(captura.weight).toFixed(2))));
        setLength(String(Number(unidades.comprimentoDe(captura.length).toFixed(1))));
        setSpotId(captura.spotId ?? "");
        setSpotName(captura.spotName ?? "");
        setRegion(captura.spotId ? "" : (captura.region ?? ""));
        setCaughtAt(hoje(new Date(captura.caughtAt)));
        setFotos(fotosExistentes(captura.photos.map((p) => p.url)));
        setNotes(captura.notes ?? "");
        setCoordenada(
          captura.latitude != null && captura.longitude != null
            ? { latitude: captura.latitude, longitude: captura.longitude }
            : null,
        );
      })
      .catch((e) =>
        setErroGeral(e instanceof Error ? e.message : "Não foi possível carregar o formulário"),
      )
      .finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega uma vez, ao abrir
  }, []);

  // Nome digitado -> espécie do catálogo. A collation do banco é
  // accent-insensitive, mas a comparação aqui é no navegador: normalizamos
  // caixa e acento na mão para "matrinxa" achar "Matrinxã".
  const especieEscolhida = useMemo(
    () => especies.find((e) => normalizar(e.name) === normalizar(nomeEspecie)) ?? null,
    [especies, nomeEspecie],
  );
  // Na edição, o pesqueiro da captura entra na lista mesmo desativado (a API
  // aceita manter o mesmo); para captura nova, só os da lista.
  const opcoesPesqueiro = useMemo(() => {
    const atual = original?.spot;
    return atual && !pesqueiros.some((p) => p.id === atual.id) ? [...pesqueiros, atual] : pesqueiros;
  }, [pesqueiros, original]);
  const pesqueiroEscolhido = opcoesPesqueiro.find((p) => p.id === spotId) ?? null;

  /** Depois de uma ação de admin: recarrega a lista e remonta o combobox. */
  async function recarregarPesqueiros(escolher?: FishingSpot) {
    setPesqueiros(await adminApi.listSpots());
    if (escolher) {
      setSpotId(escolher.id);
      setSpotName("");
    }
    setVersaoPesqueiro((v) => v + 1);
  }

  async function alternarPesqueiroAtivo(pesqueiro: FishingSpot) {
    const pergunta = `Desativar ${pesqueiro.name} (${pesqueiro.location})? Ele sai da lista de captura nova; as capturas antigas continuam mostrando o lugar.`;
    if (pesqueiro.isActive && !confirm(pergunta)) return;
    setErroAdmin(null);
    try {
      await adminApi.setSpotActive(pesqueiro.id, !pesqueiro.isActive);
      await recarregarPesqueiros();
    } catch (e) {
      setErroAdmin(e instanceof Error ? e.message : "Não foi possível alterar o pesqueiro");
    }
  }

  /** Valida tudo de uma vez e devolve os erros encontrados. */
  function validar(): Erros {
    const encontrados: Erros = {};

    if (!nomeEspecie.trim()) {
      encontrados.especie = "Escolha a espécie";
    } else if (!especieEscolhida) {
      encontrados.especie = "Espécie não encontrada no catálogo";
    }

    const peso = Number(weight);
    if (!weight.trim()) {
      encontrados.weight = "Informe o peso";
    } else if (!Number.isFinite(peso) || peso <= 0) {
      encontrados.weight = "O peso precisa ser maior que zero";
    }

    const comprimento = Number(length);
    if (!length.trim()) {
      encontrados.length = "Informe o comprimento";
    } else if (!Number.isFinite(comprimento) || comprimento <= 0) {
      encontrados.length = "O comprimento precisa ser maior que zero";
    }

    if (!caughtAt) {
      encontrados.caughtAt = "Informe a data";
    } else if (caughtAt > hoje()) {
      encontrados.caughtAt = "A data não pode estar no futuro";
    }

    // RGN-07: pelo menos uma foto. As fotos sobem assim que são escolhidas;
    // na hora de salvar, todas precisam ter terminado de subir.
    if (fotos.length === 0) {
      encontrados.fotos = "Adicione pelo menos uma foto";
    } else if (fotos.some((f) => f.status === "comprimindo" || f.status === "enviando")) {
      encontrados.fotos = "Aguarde o envio das fotos terminar";
    } else if (fotos.some((f) => f.status === "erro")) {
      encontrados.fotos = "Alguma foto não foi enviada: tente de novo ou remova";
    }

    return encontrados;
  }

  /** Envia; se a API recusar por faixa, guarda a tentativa e abre a confirmação. */
  async function enviar(corpo: CatchInput, especie: FishSpecies) {
    setErroGeral(null);
    setEnviando(true);
    try {
      if (editando) await catchesApi.update(id!, corpo);
      else await catchesApi.create(corpo);
      navigate("/perfil");
    } catch (e) {
      if (e instanceof ApiError && e.code === "OUT_OF_RANGE" && !corpo.confirmOutOfRange) {
        setForaDaFaixa({ corpo, especie, detalhes: e.details as OutOfRangeDetail[] });
      } else {
        setErroGeral(e instanceof Error ? e.message : "Não foi possível salvar a captura");
      }
    } finally {
      setEnviando(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErroGeral(null);

    const encontrados = validar();
    setErros(encontrados);
    if (Object.keys(encontrados).length > 0) return;

    const pesoKg = unidades.pesoParaKg(Number(weight));
    const comprimentoCm = unidades.comprimentoParaCm(Number(length));
    // Edição de captura já sinalizada, sem mexer em espécie, peso nem
    // comprimento: a medida já foi confirmada uma vez, não pergunta de novo.
    const jaConfirmada =
      editando &&
      original !== null &&
      original.isFlaggedForReview &&
      original.speciesId === especieEscolhida!.id &&
      Math.abs(original.weight - pesoKg) < 0.005 &&
      Math.abs(original.length - comprimentoCm) < 0.05;

    enviar(
      {
        speciesId: especieEscolhida!.id,
        // Com pesqueiro do catálogo, a API preenche a região pelo `location`
        // dele; sem, vale o que o usuário digitou.
        spotId: spotId || null,
        spotName: spotId ? null : spotName.trim() || null,
        region: spotId ? null : region.trim() || null,
        // Digitado na unidade do usuário; a API recebe sempre kg e cm.
        weight: pesoKg,
        length: comprimentoCm,
        // A ordem da lista é a ordem das fotos: a primeira é a capa.
        photoUrls: fotos.map((f) => f.url!),
        notes: notes.trim() || null,
        latitude: coordenada?.latitude ?? null,
        longitude: coordenada?.longitude ?? null,
        // O <input type="date"> só dá o dia. Fixando meio-dia local, a conversão
        // para UTC não empurra o registro para o dia anterior ou seguinte.
        caughtAt: new Date(`${caughtAt}T12:00:00`).toISOString(),
        ...(jaConfirmada && { confirmOutOfRange: true }),
      },
      especieEscolhida!,
    );
  }

  /** RGN-09: só o autor apaga (a API confere de novo). */
  async function excluir() {
    if (!confirm("Excluir esta captura? Ela some do feed, da Dex e das estatísticas, e não dá para desfazer.")) return;
    setErroGeral(null);
    setExcluindo(true);
    try {
      await catchesApi.remove(id!);
      navigate("/perfil");
    } catch (e) {
      setErroGeral(e instanceof Error ? e.message : "Não foi possível excluir a captura");
      setExcluindo(false);
    }
  }

  const faixaPeso = especieEscolhida
    ? unidades.faixaPeso(especieEscolhida.minWeight, especieEscolhida.maxWeight)
    : null;
  const faixaTamanho = especieEscolhida
    ? unidades.faixaComprimento(especieEscolhida.minLength, especieEscolhida.maxLength)
    : null;

  return (
    <section className="captura">
      <h2>{editando ? "Editar captura" : "Registrar captura"}</h2>
      <p className="captura-ajuda">
        {editando
          ? "Peso e comprimento são conferidos de novo com a faixa da espécie ao salvar."
          : "Todo peixe registrado desbloqueia a espécie na sua Dex."}
      </p>

      {/* noValidate: a validação é a nossa, para as mensagens saírem em português. */}
      <form className="captura-form" onSubmit={handleSubmit} noValidate>
        {/* key: na edição, remonta com o nome da espécie quando a captura chega. */}
        <CampoEspecie
          key={original?.id ?? "nova"}
          especies={especies}
          valor={nomeEspecie}
          aoMudar={setNomeEspecie}
          carregando={carregando}
          erro={erros.especie}
        >
          {especieEscolhida && (
            <span className="campo-dica">
              ✓ {especieEscolhida.scientificName}
              {(faixaPeso || faixaTamanho) &&
                ` · faixa esperada: ${[faixaPeso, faixaTamanho].filter(Boolean).join(", ")}`}
            </span>
          )}
        </CampoEspecie>

        <div className="captura-dupla">
          <label>
            Peso ({unidades.rotuloPeso}) *
            <input
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              placeholder="3.40"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              aria-invalid={Boolean(erros.weight)}
            />
            {erros.weight && <span className="campo-erro">{erros.weight}</span>}
          </label>

          <label>
            Comprimento ({unidades.rotuloComprimento}) *
            <input
              type="number"
              step="0.1"
              min="0"
              inputMode="decimal"
              placeholder="52"
              value={length}
              onChange={(e) => setLength(e.target.value)}
              aria-invalid={Boolean(erros.length)}
            />
            {erros.length && <span className="campo-erro">{erros.length}</span>}
          </label>
        </div>

        <CampoPesqueiro
          key={`${original?.id ?? "nova"}-${versaoPesqueiro}`}
          pesqueiros={opcoesPesqueiro}
          spotId={spotId}
          spotName={spotName}
          carregando={carregando}
          aoMudar={(pesqueiro, texto) => {
            setSpotId(pesqueiro?.id ?? "");
            setSpotName(pesqueiro ? "" : texto);
          }}
        >
          {pesqueiroEscolhido ? (
            <span className="campo-dica">
              Região: {pesqueiroEscolhido.location} (vem do pesqueiro)
              {!pesqueiroEscolhido.isActive && " · pesqueiro desativado"}
            </span>
          ) : (
            spotName.trim() && (
              <span className="campo-dica">Fora da lista: “{spotName.trim()}” fica como o nome do local.</span>
            )
          )}
        </CampoPesqueiro>

        {!pesqueiroEscolhido && (
          <label>
            Cidade / região
            <input
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder="Salto, SP"
              maxLength={120}
            />
          </label>
        )}

        {ehAdmin && (
          <div className="captura-admin">
            <span>🛡 Admin</span>
            {pesqueiroEscolhido && (
              <>
                <button type="button" className="secundario" onClick={() => setFormPesqueiro("editar")}>
                  ✏️ Editar pesqueiro
                </button>
                <button
                  type="button"
                  className={pesqueiroEscolhido.isActive ? "perigo" : undefined}
                  onClick={() => alternarPesqueiroAtivo(pesqueiroEscolhido)}
                >
                  {pesqueiroEscolhido.isActive ? "Desativar" : "Reativar"}
                </button>
              </>
            )}
            <button type="button" className="secundario" onClick={() => setFormPesqueiro("novo")}>
              + Novo pesqueiro
            </button>
            {erroAdmin && <span className="campo-erro">{erroAdmin}</span>}
          </div>
        )}

        <div className="captura-coordenada">
          {coordenada ? (
            <p className="campo-dica">
              <Icone nome="local" padrao="📍" /> {coordenada.latitude}, {coordenada.longitude}{" "}
              <button type="button" className="link" onClick={() => setCoordenada(null)}>
                remover
              </button>
              <br />
              Só você vê a coordenada exata; os outros veem só a região, a menos que
              você ative "compartilhar localização exata" nas Configurações.
            </p>
          ) : (
            <button type="button" className="secundario" onClick={usarMinhaLocalizacao} disabled={localizando}>
              {localizando ? (
                "Localizando…"
              ) : (
                <>
                  <Icone nome="local" padrao="📍" /> Usar minha localização atual (opcional)
                </>
              )}
            </button>
          )}
          {erroLocal && <span className="campo-erro">{erroLocal}</span>}
        </div>

        <label>
          Data da captura *
          <input
            type="date"
            value={caughtAt}
            max={hoje()}
            onChange={(e) => setCaughtAt(e.target.value)}
            aria-invalid={Boolean(erros.caughtAt)}
          />
          {erros.caughtAt && <span className="campo-erro">{erros.caughtAt}</span>}
        </label>

        {/* <fieldset> e não <label>: dentro de um label, clicar em qualquer
            botão das miniaturas "clicaria" também o primeiro input. */}
        <fieldset className="captura-fotos">
          <legend>Fotos * (a primeira é a capa)</legend>
          <PhotoPicker fotos={fotos} setFotos={atualizarFotos} invalido={Boolean(erros.fotos)} />
          {erros.fotos && <span className="campo-erro">{erros.fotos}</span>}
        </fieldset>

        <label>
          Observações
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Clima, isca, equipamento…"
            maxLength={2000}
          />
        </label>

        {erroGeral && <p className="erro">{erroGeral}</p>}

        <button type="submit" disabled={enviando || carregando || excluindo || (editando && !original)}>
          {enviando ? "Salvando…" : editando ? "Salvar alterações" : "Salvar captura"}
        </button>
      </form>

      {/* Excluir: separado do formulário, embaixo e em vermelho — é a única
          ação daqui que não dá para desfazer. */}
      {editando && original && (
        <div className="captura-perigo">
          <p className="campo-dica">Excluir apaga a captura, as fotos dela, as curtidas e os comentários.</p>
          <button type="button" className="perigo" onClick={excluir} disabled={excluindo || enviando}>
            {excluindo ? "Excluindo…" : "Excluir captura"}
          </button>
        </div>
      )}

      {formPesqueiro && (
        <SpotForm
          pesqueiro={formPesqueiro === "editar" ? (pesqueiroEscolhido ?? undefined) : undefined}
          // O "outro lugar" digitado vira a sugestão do cadastro novo.
          sugestao={formPesqueiro === "novo" ? { name: spotName.trim(), location: region.trim() } : undefined}
          aoCancelar={() => setFormPesqueiro(null)}
          aoSalvar={async (salvo) => {
            setFormPesqueiro(null);
            setErroAdmin(null);
            await recarregarPesqueiros(salvo);
          }}
        />
      )}

      {foraDaFaixa && (
        <ConfirmacaoForaDaFaixa
          tentativa={foraDaFaixa}
          enviando={enviando}
          aoCorrigir={() => setForaDaFaixa(null)}
          aoConfirmar={() => {
            const { corpo, especie } = foraDaFaixa;
            setForaDaFaixa(null);
            enviar({ ...corpo, confirmOutOfRange: true }, especie);
          }}
        />
      )}
    </section>
  );
}

/**
 * Combobox da espécie: digitar filtra (nome popular ou científico, sem caixa
 * nem acento — "colossoma" acha o tambaqui), mas a lista mostra só o nome
 * popular: uma linha por opção, cabem 7 no celular em vez de 5, e o
 * científico aparece na dica depois de escolher. Setas andam pela lista,
 * Enter escolhe, Esc fecha (de novo, limpa) e Tab escolhe a destacada e segue. O texto é do Downshift, que só
 * avisa a página (`aoMudar`); a espécie escolhida continua sendo derivada dele
 * lá, como antes. Controlar o texto daqui (`inputValue`) perde letras quando
 * se digita rápido: o aviso chega depois de o React repor o valor antigo.
 * Não é <label> em volta de tudo: com a lista dentro do rótulo, clicar numa
 * opção também "clicaria" o rótulo.
 */
function CampoEspecie({
  especies,
  valor,
  aoMudar,
  carregando,
  erro,
  children,
}: {
  especies: FishSpecies[];
  valor: string;
  aoMudar: (valor: string) => void;
  carregando: boolean;
  erro?: string;
  children?: ReactNode;
}) {
  const filtradas = useMemo(() => {
    const busca = normalizar(valor);
    if (!busca) return especies;
    return especies.filter(
      (e) => normalizar(e.name).includes(busca) || normalizar(e.scientificName).includes(busca),
    );
  }, [especies, valor]);

  const { isOpen, highlightedIndex, getLabelProps, getInputProps, getMenuProps, getItemProps } = useCombobox({
    items: filtradas,
    itemToString: (e) => e?.name ?? "",
    initialInputValue: valor,
    onInputValueChange: ({ inputValue }) => aoMudar(inputValue ?? ""),
  });
  const aberta = isOpen && filtradas.length > 0;

  return (
    <div className="combo">
      <label {...getLabelProps()}>Espécie *</label>
      <div className="combo-caixa">
        <input
          {...getInputProps({
            placeholder: carregando ? "Carregando espécies…" : "Digite para buscar…",
            disabled: carregando,
            "aria-invalid": Boolean(erro),
          })}
        />
        {/* getMenuProps sempre: o Downshift precisa da lista montada, mesmo fechada. */}
        <ul className="combo-lista" hidden={!aberta} {...getMenuProps()}>
          {aberta &&
            filtradas.map((especie, index) => (
              <li
                key={especie.id}
                className={index === highlightedIndex ? "combo-opcao destacada" : "combo-opcao"}
                {...getItemProps({ item: especie, index })}
              >
                {especie.name}
              </li>
            ))}
        </ul>
      </div>
      {erro && <span className="campo-erro">{erro}</span>}
      {children}
    </div>
  );
}

/**
 * Combobox do pesqueiro. Diferente do da espécie, aqui a escolha é por item,
 * não pelo texto: o mesmo nome pode existir em duas cidades (a chave é nome +
 * cidade), então cada opção mostra a cidade e a escolha é o objeto do
 * Downshift. Digitar depois de escolher desfaz a escolha: o texto passa a ser
 * "outro lugar" (`aoMudar(null, texto)`). Esc fecha; de novo, limpa.
 */
function CampoPesqueiro({
  pesqueiros,
  spotId,
  spotName,
  carregando,
  aoMudar,
  children,
}: {
  pesqueiros: FishingSpot[];
  spotId: string;
  spotName: string;
  carregando: boolean;
  aoMudar: (pesqueiro: FishingSpot | null, texto: string) => void;
  children?: ReactNode;
}) {
  const inicial = pesqueiros.find((p) => p.id === spotId) ?? null;
  const [busca, setBusca] = useState(inicial?.name ?? spotName);
  const filtrados = useMemo(() => {
    const termo = normalizar(busca);
    if (!termo) return pesqueiros;
    return pesqueiros.filter((p) => normalizar(p.name).includes(termo) || normalizar(p.location).includes(termo));
  }, [pesqueiros, busca]);

  const { isOpen, highlightedIndex, getLabelProps, getInputProps, getMenuProps, getItemProps } = useCombobox({
    items: filtrados,
    itemToString: (p) => p?.name ?? "",
    initialSelectedItem: inicial,
    initialInputValue: inicial?.name ?? spotName,
    onInputValueChange: ({ type, inputValue = "", selectedItem }) => {
      setBusca(inputValue);
      // Digitar nunca é escolher, nem se bater com um nome: só clique, Enter
      // ou Tab numa opção ligam a captura ao catálogo.
      const digitou = type === useCombobox.stateChangeTypes.InputChange;
      aoMudar(!digitou && selectedItem?.name === inputValue ? selectedItem : null, inputValue);
    },
    // Trocar por outra opção de mesmo nome (outra cidade) não muda o texto.
    onSelectedItemChange: ({ selectedItem }) => {
      if (selectedItem) aoMudar(selectedItem, selectedItem.name);
    },
  });
  const aberta = isOpen && filtrados.length > 0;

  return (
    <div className="combo">
      <label {...getLabelProps()}>Pesqueiro</label>
      <div className="combo-caixa">
        <input
          {...getInputProps({
            placeholder: carregando ? "Carregando pesqueiros…" : "Busque na lista ou digite o local",
            disabled: carregando,
            maxLength: 180,
          })}
        />
        <ul className="combo-lista" hidden={!aberta} {...getMenuProps()}>
          {aberta &&
            filtrados.map((p, index) => (
              <li
                key={p.id}
                className={index === highlightedIndex ? "combo-opcao destacada" : "combo-opcao"}
                {...getItemProps({ item: p, index })}
              >
                {p.name}{" "}
                <span className="combo-detalhe">
                  · {p.location}
                  {!p.isActive && " · desativado"}
                </span>
              </li>
            ))}
        </ul>
      </div>
      {children}
    </div>
  );
}

const NOMES_CAMPO = { weight: "peso", length: "comprimento" } as const;

/** Diálogo do RGN-08: a medida está fora da faixa plausível da espécie. */
function ConfirmacaoForaDaFaixa({
  tentativa,
  enviando,
  aoCorrigir,
  aoConfirmar,
}: {
  tentativa: ForaDaFaixa;
  enviando: boolean;
  aoCorrigir: () => void;
  aoConfirmar: () => void;
}) {
  const { corpo, especie, detalhes } = tentativa;
  // O corpo e a faixa vêm em kg/cm (da API); a tela mostra na unidade do usuário.
  const unidades = useUnidades();
  const valor = (d: OutOfRangeDetail) =>
    d.campo === "weight" ? unidades.peso(corpo.weight) : unidades.comprimento(corpo.length);
  const faixa = (d: OutOfRangeDetail) =>
    d.campo === "weight" ? unidades.faixaPeso(d.min, d.max) : unidades.faixaComprimento(d.min, d.max);

  return (
    <div className="captura-dialogo-fundo">
      <div className="captura-dialogo" role="alertdialog" aria-modal="true" aria-labelledby="titulo-faixa">
        <h3 id="titulo-faixa">Confere essa medida?</h3>
        <ul>
          {detalhes.map((d) => (
            <li key={d.campo}>
              O {NOMES_CAMPO[d.campo]} informado,{" "}
              <strong>{valor(d)}</strong>, está fora da faixa plausível para{" "}
              <strong>{especie.name}</strong> ({faixa(d)}).
            </li>
          ))}
        </ul>
        <p className="campo-dica">
          Se o valor estiver certo, a captura é registrada normalmente e fica
          sinalizada para revisão. Se foi erro de digitação, corrija antes de salvar.
        </p>
        <div className="captura-dialogo-botoes">
          <button type="button" className="secundario" onClick={aoCorrigir} disabled={enviando}>
            Corrigir
          </button>
          <button type="button" onClick={aoConfirmar} disabled={enviando}>
            Está certo, registrar
          </button>
        </div>
      </div>
    </div>
  );
}
