package com.financecontrol;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.scheduling.annotation.EnableAsync;

import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.util.Objects;
import java.util.Properties;
import java.util.TimeZone;

/* Os @Scheduled so ligam pela AgendadorConfig: no Railway quem roda as tarefas e o servico "tarefas". */
@EnableAsync
@SpringBootApplication
public class FinanceControlApplication {

    private static final Duration PRAZO_DO_BANCO = Duration.ofMinutes(10);
    private static final Duration INTERVALO_DO_BANCO = Duration.ofSeconds(5);

    @PostConstruct
    public void init() {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
    }

    public static void main(String[] args) throws InterruptedException {
        boolean modoTarefas = "tarefas".equals(System.getenv("APP_MODO"));
        if (modoTarefas) esperarBanco();

        ConfigurableApplicationContext ctx = SpringApplication.run(FinanceControlApplication.class, args);
        /* modo tarefas (servico "tarefas", sem web): o ExecutorDeTarefas ja rodou; fecha o contexto, o que
           espera a fila de e-mail esvaziar, e sai com o codigo dele para o Railway marcar falha */
        if ("tarefas".equals(ctx.getEnvironment().getProperty("app.modo"))) {
            System.exit(SpringApplication.exit(ctx));
        }
    }

    /* O Postgres no Railway dorme sem uso e o disparo do cron e quem o acorda: ele pode levar minutos para
       aceitar conexoes. Sem banco o Hibernate derruba a subida do Spring, entao a espera vem antes dela.
       Mesmos DB_* (e padroes) do spring.datasource em application.properties. */
    private static void esperarBanco() throws InterruptedException {
        String url = "jdbc:postgresql://%s:%s/%s".formatted(
                env("DB_HOST", "localhost"), env("DB_PORT", "5432"), env("DB_NAME", "finance-control"));
        Properties props = new Properties();
        props.setProperty("user", env("DB_USER", "user"));
        props.setProperty("password", env("DB_PASSWORD", "test"));
        props.setProperty("connectTimeout", "10");
        props.setProperty("loginTimeout", "15");

        long limite = System.nanoTime() + PRAZO_DO_BANCO.toNanos();
        for (int tentativa = 1; ; tentativa++) {
            try {
                DriverManager.getConnection(url, props).close();
                if (tentativa > 1) System.out.println("Banco disponivel apos " + tentativa + " tentativas.");
                return;
            } catch (SQLException e) {
                if (System.nanoTime() + INTERVALO_DO_BANCO.toNanos() >= limite) {
                    System.out.println("Banco indisponivel ha " + PRAZO_DO_BANCO.toMinutes() + " min; desistindo: " + e.getMessage());
                    return; // segue para o Spring, que falha com o erro completo e o codigo de saida
                }
                System.out.println("Banco indisponivel (tentativa " + tentativa + "): " + e.getMessage());
                Thread.sleep(INTERVALO_DO_BANCO);
            }
        }
    }

    private static String env(String nome, String padrao) {
        return Objects.requireNonNullElse(System.getenv(nome), padrao);
    }
}
