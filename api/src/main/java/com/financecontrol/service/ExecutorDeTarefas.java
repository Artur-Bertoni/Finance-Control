package com.financecontrol.service;

import com.financecontrol.service.finny.FinnyLearningScheduler;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

/**
 * O servico "tarefas" do Railway: o mesmo jar, com APP_MODO=tarefas e sem servidor web, que o cron do
 * Railway dispara algumas vezes por dia (ver .railway/railway.ts). A cada disparo roda o que ja passou da
 * hora e ainda nao rodou hoje, anota em tarefa_execucao e sai. Disparo repetido ou atrasado nao roda nada
 * duas vezes; um disparo que falhe e coberto pelo seguinte do mesmo dia.
 *
 * <p>Os horarios sao os mesmos dos @Scheduled (fuso app.scheduler.timezone), que continuam valendo quando
 * a api roda as tarefas por conta propria (na maquina).
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "app.modo", havingValue = "tarefas")
public class ExecutorDeTarefas implements ApplicationRunner, ExitCodeGenerator {

    private record Tarefa(String nome, LocalTime hora, DayOfWeek soNoDia, Runnable fazer) { }

    private final JdbcTemplate jdbc;
    private final ZoneId fuso;
    private final List<Tarefa> tarefas;
    private int codigoDeSaida = 0;

    public ExecutorDeTarefas(JdbcTemplate jdbc,
                             EmailScheduler emails,
                             GoalNotificationScheduler metas,
                             InstallmentMaturationScheduler parcelas,
                             FinnyLearningScheduler finny,
                             @Value("${app.scheduler.timezone:America/Sao_Paulo}") String fuso) {
        this.jdbc = jdbc;
        this.fuso = ZoneId.of(fuso);
        this.tarefas = List.of(
                new Tarefa("parcelas", LocalTime.of(0, 10), null, parcelas::matureDueInstallments),
                new Tarefa("emails-semanais", LocalTime.of(8, 0), null, emails::sendWeeklyReminders),
                new Tarefa("metas", LocalTime.of(8, 30), null, metas::processGoals),
                new Tarefa("finny", LocalTime.of(9, 0), DayOfWeek.MONDAY, finny::learnFromBehavior));
    }

    @Override
    public void run(ApplicationArguments args) {
        ZonedDateTime agora = ZonedDateTime.now(fuso);
        LocalDate hoje = agora.toLocalDate();
        int rodou = 0;
        for (Tarefa t : tarefas) {
            if (t.soNoDia() != null && hoje.getDayOfWeek() != t.soNoDia()) continue;
            if (agora.toLocalTime().isBefore(t.hora()) || jaRodou(t.nome(), hoje)) continue;
            try {
                log.info("Tarefa {}: comecando", t.nome());
                t.fazer().run();
                marcar(t.nome(), hoje);
                rodou++;
                log.info("Tarefa {}: pronta", t.nome());
            } catch (Exception e) {
                codigoDeSaida = 1;
                log.error("Tarefa {} falhou (o proximo disparo de hoje tenta de novo): {}", t.nome(), e.getMessage(), e);
            }
        }
        log.info("Tarefas: {} rodaram as {} ({})", rodou, agora.toLocalTime().withNano(0), fuso);
    }

    private boolean jaRodou(String nome, LocalDate hoje) {
        List<LocalDate> d = jdbc.queryForList(
                "SELECT \"ultima_data\" FROM \"tarefa_execucao\" WHERE \"nome\" = ?", LocalDate.class, nome);
        return !d.isEmpty() && !d.get(0).isBefore(hoje);
    }

    private void marcar(String nome, LocalDate hoje) {
        jdbc.update("INSERT INTO \"tarefa_execucao\" (\"nome\", \"ultima_data\", \"executada_em\") VALUES (?, ?, CURRENT_TIMESTAMP) "
                + "ON CONFLICT (\"nome\") DO UPDATE SET \"ultima_data\" = EXCLUDED.\"ultima_data\", \"executada_em\" = CURRENT_TIMESTAMP",
                nome, hoje);
    }

    @Override
    public int getExitCode() {
        return codigoDeSaida;
    }
}
