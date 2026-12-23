"""Monta o atalho "Enviar ao Painel" do iPhone. Não leva endereço nem chave: o iPhone pergunta ao instalar."""
import plistlib, sys, uuid

novo = lambda: str(uuid.uuid4()).upper()
T_TEXTO, T_PARTES, T_1, T_2, T_ENVIO, T_FIM, GRUPO = (novo() for _ in range(7))
SINAL = '\ufffc'

def saida(u, nome): return {'Type': 'ActionOutput', 'OutputUUID': u, 'OutputName': nome}
def anexo(v): return {'Value': v, 'WFSerializationType': 'WFTextTokenAttachment'}
def texto(*partes):
    s, anexos = '', {}
    for p in partes:
        if isinstance(p, str): s += p
        else: anexos['{%d, 1}' % len(s)] = p; s += SINAL
    return {'Value': {'string': s, 'attachmentsByRange': anexos}, 'WFSerializationType': 'WFTextTokenString'}
def campos(d): return {'Value': {'WFDictionaryFieldValueItems': [{'WFItemType': 0, 'WFKey': texto(k), 'WFValue': texto(v)} for k, v in d.items()]}, 'WFSerializationType': 'WFDictionaryFieldValue'}
def acao(nome, **p): return {'WFWorkflowActionIdentifier': 'is.workflow.actions.' + nome, 'WFWorkflowActionParameters': p}

endereco, chave = saida(T_1, 'Endereço'), saida(T_2, 'Chave')
item = {'Type': 'Variable', 'VariableName': 'Repeat Item'}
def prop(nome, chave_, *extra): return {**item, 'Aggrandizements': [{'Type': 'WFPropertyVariableAggrandizement', 'PropertyName': nome, 'PropertyUserInfo': chave_}, *extra]}
nome = prop('Name', 'WFItemName')
data = prop('Creation Date', 'WFFileCreationDate', {'Type': 'WFDateFormatVariableAggrandizement', 'WFDateFormatStyle': 'ISO 8601', 'WFISO8601IncludeTime': True})
T_NOME = novo()

acoes = [
    acao('gettext', UUID=T_TEXTO, WFTextActionText=''),
    acao('text.split', UUID=T_PARTES, text=anexo(saida(T_TEXTO, 'Text')), WFTextSeparator='Spaces'),
    acao('getitemfromlist', UUID=T_1, WFInput=anexo(saida(T_PARTES, 'Split Text')), WFItemSpecifier='First Item'),
    acao('getitemfromlist', UUID=T_2, WFInput=anexo(saida(T_PARTES, 'Split Text')), WFItemSpecifier='Last Item'),
    acao('repeat.each', GroupingIdentifier=GRUPO, WFControlFlowMode=0, WFInput=anexo({'Type': 'ExtensionInput'})),
    acao('urlencode', UUID=T_NOME, WFEncodeMode='Encode', WFInput=texto(nome)),
    acao('downloadurl', UUID=T_ENVIO, WFURL=texto(endereco, '/api/atalho'), WFHTTPMethod='POST', ShowHeaders=True,
         WFHTTPHeaders=campos({'x-atalho': chave, 'x-nome': saida(T_NOME, 'URL Encoded Text'), 'x-data': data}),
         WFHTTPBodyType='File', WFRequestVariable=anexo(item)),
    acao('repeat.each', GroupingIdentifier=GRUPO, WFControlFlowMode=2),
    acao('downloadurl', UUID=T_FIM, WFURL=texto(endereco, '/api/atalho'), WFHTTPMethod='GET', ShowHeaders=True, WFHTTPHeaders=campos({'x-atalho': chave})),
    acao('showresult', Text=texto(saida(T_FIM, 'Contents of URL'))),
]
atalho = {
    'WFWorkflowActions': acoes, 'WFWorkflowClientVersion': '2605.0.5', 'WFWorkflowMinimumClientVersion': 900, 'WFWorkflowMinimumClientVersionString': '900',
    'WFWorkflowIcon': {'WFWorkflowIconStartColor': 431817727, 'WFWorkflowIconGlyphNumber': 59511},
    'WFWorkflowTypes': ['ActionExtension'], 'WFWorkflowHasShortcutInputVariables': True, 'WFWorkflowHasOutputFallback': False,
    'WFWorkflowInputContentItemClasses': ['WFImageContentItem', 'WFPhotoMediaContentItem', 'WFAVAssetContentItem', 'WFGenericFileContentItem', 'WFPDFContentItem'],
    'WFWorkflowOutputContentItemClasses': [],
    'WFWorkflowNoInputBehavior': {'Name': 'WFWorkflowNoInputBehaviorAskForInput', 'Parameters': {'ItemClass': 'WFPhotoMediaContentItem', 'SelectMultiple': True}},
    'WFWorkflowImportQuestions': [{'ActionIndex': 0, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '', 'Text': 'Cole aqui a chave copiada no Painel Drives (aba Contas)'}],
}
with open(sys.argv[1], 'wb') as f: plistlib.dump(atalho, f, fmt=plistlib.FMT_BINARY)
