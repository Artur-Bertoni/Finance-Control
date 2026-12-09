package com.financecontrol;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.scheduling.annotation.EnableAsync;
import java.util.TimeZone;

/* Os @Scheduled so ligam pela AgendadorConfig: no Railway quem roda as tarefas e o servico "tarefas". */
@EnableAsync
@SpringBootApplication
public class FinanceControlApplication {

    @PostConstruct
    public void init() {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
    }

    public static void main(String[] args) {
        ConfigurableApplicationContext ctx = SpringApplication.run(FinanceControlApplication.class, args);
        /* modo tarefas (servico "tarefas", sem web): o ExecutorDeTarefas ja rodou; fecha o contexto, o que
           espera a fila de e-mail esvaziar, e sai com o codigo dele para o Railway marcar falha */
        if ("tarefas".equals(ctx.getEnvironment().getProperty("app.modo"))) {
            System.exit(SpringApplication.exit(ctx));
        }
    }
}
