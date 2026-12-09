package com.financecontrol.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Liga os @Scheduled dentro da api. Na maquina fica ligado (padrao). No Railway a api sobe com
 * APP_AGENDADOR_ATIVO=false e quem roda as tarefas e o servico "tarefas" (ExecutorDeTarefas): a api
 * pode dormir sem perder o e-mail das 8h.
 */
@Configuration
@EnableScheduling
@ConditionalOnExpression("${app.agendador.ativo:true} and '${app.modo:api}' != 'tarefas'")
public class AgendadorConfig {
}
