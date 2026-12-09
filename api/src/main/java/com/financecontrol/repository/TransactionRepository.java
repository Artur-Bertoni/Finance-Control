package com.financecontrol.repository;

import com.financecontrol.entity.Transaction;
import com.financecontrol.enums.TransactionType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;

public interface TransactionRepository extends JpaRepository<Transaction, Long> {

    @Query("SELECT t FROM Transaction t " +
           "WHERE t.userId = :userId " +
           "AND t.date BETWEEN :startDate AND :endDate " +
           "AND (:categoryId IS NULL OR t.category.id = :categoryId) " +
           "AND (:accountId IS NULL OR t.account.id = :accountId) " +
           "ORDER BY t.date DESC, t.id DESC")
    List<Transaction> findAllFiltered(
            @Param("userId") Long userId,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate,
            @Param("categoryId") Long categoryId,
            @Param("accountId") Long accountId);

    @Query("SELECT YEAR(t.date), MONTH(t.date), t.type, SUM(t.value) " +
           "FROM Transaction t " +
           "WHERE t.userId = :userId " +
           "AND t.date BETWEEN :startDate AND :endDate " +
           "AND (t.transferPartnerId IS NULL OR t.transferPartnerId = 0) " +
           "AND (:accountId IS NULL OR t.account.id = :accountId) " +
           "GROUP BY YEAR(t.date), MONTH(t.date), t.type " +
           "ORDER BY YEAR(t.date), MONTH(t.date)")
    List<Object[]> findMonthlyTotals(
            @Param("userId") Long userId,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate,
            @Param("accountId") Long accountId);

    @Query("SELECT t.category.id, t.category.name, t.category.iconKey, t.type, SUM(t.value) " +
           "FROM Transaction t " +
           "WHERE t.userId = :userId " +
           "AND t.date BETWEEN :startDate AND :endDate " +
           "AND (t.transferPartnerId IS NULL OR t.transferPartnerId = 0) " +
           "AND (:accountId IS NULL OR t.account.id = :accountId) " +
           "GROUP BY t.category.id, t.category.name, t.category.iconKey, t.type")
    List<Object[]> findCategoryTotals(
            @Param("userId") Long userId,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate,
            @Param("accountId") Long accountId);

    @Query("SELECT COALESCE(SUM(t.value), 0.0) FROM Transaction t " +
           "WHERE t.userId = :userId AND t.date BETWEEN :startDate AND :endDate " +
           "AND t.type = :type AND (t.transferPartnerId IS NULL OR t.transferPartnerId = 0)")
    Double sumForGoal(@Param("userId") Long userId, @Param("startDate") LocalDate startDate,
                      @Param("endDate") LocalDate endDate, @Param("type") TransactionType type);

    @Query("SELECT COALESCE(SUM(t.value), 0.0) FROM Transaction t " +
           "WHERE t.userId = :userId AND t.date BETWEEN :startDate AND :endDate " +
           "AND t.type = :type AND t.category.id IN :categoryIds " +
           "AND (t.transferPartnerId IS NULL OR t.transferPartnerId = 0)")
    Double sumForGoalByCategories(@Param("userId") Long userId, @Param("startDate") LocalDate startDate,
                                  @Param("endDate") LocalDate endDate, @Param("type") TransactionType type,
                                  @Param("categoryIds") List<Long> categoryIds);

    @Query("SELECT COALESCE(SUM(t.value), 0.0) FROM Transaction t " +
           "WHERE t.userId = :userId AND t.date BETWEEN :startDate AND :endDate " +
           "AND t.type = :type AND t.transactionLocale.id IN :localeIds " +
           "AND (t.transferPartnerId IS NULL OR t.transferPartnerId = 0)")
    Double sumForGoalByLocales(@Param("userId") Long userId, @Param("startDate") LocalDate startDate,
                               @Param("endDate") LocalDate endDate, @Param("type") TransactionType type,
                               @Param("localeIds") List<Long> localeIds);

    @Query("SELECT COALESCE(SUM(t.value), 0.0) FROM Transaction t " +
           "WHERE t.userId = :userId AND t.date BETWEEN :startDate AND :endDate " +
           "AND t.type = :type AND t.category.id IN :categoryIds " +
           "AND t.transactionLocale.id IN :localeIds " +
           "AND (t.transferPartnerId IS NULL OR t.transferPartnerId = 0)")
    Double sumForGoalByCategoriesAndLocales(@Param("userId") Long userId, @Param("startDate") LocalDate startDate,
                                            @Param("endDate") LocalDate endDate, @Param("type") TransactionType type,
                                            @Param("categoryIds") List<Long> categoryIds,
                                            @Param("localeIds") List<Long> localeIds);

    @Query("SELECT COUNT(t) > 0 FROM Transaction t WHERE t.userId = :userId " +
           "AND t.account.id = :accountId " +
           "AND ((:categoryId IS NULL AND t.category IS NULL) OR (t.category IS NOT NULL AND t.category.id = :categoryId)) " +
           "AND ((:localeId IS NULL AND t.transactionLocale IS NULL) OR (t.transactionLocale IS NOT NULL AND t.transactionLocale.id = :localeId)) " +
           "AND t.value = :value AND t.date = :date AND t.type = :type " +
           "AND ((:installments IS NULL AND t.installmentsNumber IS NULL) OR t.installmentsNumber = :installments) " +
           "AND ((:obs IS NULL AND t.obs IS NULL) OR t.obs = :obs) " +
           "AND (t.transferPartnerId IS NULL OR t.transferPartnerId = 0)")
    @SuppressWarnings("java:S107")
    boolean existsDuplicate(@Param("userId") Long userId,
                            @Param("accountId") Long accountId,
                            @Param("categoryId") Long categoryId,
                            @Param("localeId") Long localeId,
                            @Param("value") Double value,
                            @Param("date") LocalDate date,
                            @Param("type") TransactionType type,
                            @Param("installments") Integer installments,
                            @Param("obs") String obs);

    long countByUserId(Long userId);

    long countByAccount_Id(Long accountId);

    @Query("SELECT t.transferPartnerId FROM Transaction t WHERE t.account.id = :accountId " +
           "AND t.transferPartnerId IS NOT NULL AND t.transferPartnerId <> 0")
    List<Long> findTransferPartnerIdsByAccount(@Param("accountId") Long accountId);

    @Query("SELECT t.id FROM Transaction t WHERE t.account.id = :accountId")
    List<Long> findIdsByAccount(@Param("accountId") Long accountId);

    @Query("SELECT COUNT(t) FROM Transaction t WHERE t.account.id IN :accountIds")
    long countByAccountIdIn(@Param("accountIds") List<Long> accountIds);

    @Query("SELECT COUNT(t) FROM Transaction t WHERE t.category.id IN :categoryIds")
    long countByCategoryIdIn(@Param("categoryIds") List<Long> categoryIds);

    @Query("SELECT COUNT(t) FROM Transaction t WHERE t.transactionLocale.id IN :localeIds")
    long countByTransactionLocaleIdIn(@Param("localeIds") List<Long> localeIds);

    @Query("SELECT t.id FROM Transaction t WHERE t.installmentGroupId IN :groupIds")
    List<Long> findIdsByInstallmentGroupIdIn(@Param("groupIds") List<Long> groupIds);

    @Query("SELECT t.id FROM Transaction t WHERE t.category.id = :categoryId")
    List<Long> findIdsByCategory(@Param("categoryId") Long categoryId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE Transaction t SET t.transactionLocale = NULL WHERE t.transactionLocale.id IN :localeIds")
    void clearTransactionLocales(@Param("localeIds") List<Long> localeIds);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE Transaction t SET t.transferPartnerId = 0 WHERE t.id IN :ids")
    void clearTransferPartners(@Param("ids") List<Long> ids);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM Transaction t WHERE t.account.id = :accountId")
    void deleteByAccountId(@Param("accountId") Long accountId);

    List<Transaction> findByInstallmentGroupIdOrderByInstallmentIndexAsc(Long installmentGroupId);

    List<Transaction> findByAccount_IdOrderByDateAsc(Long accountId);

    @Query("SELECT t FROM Transaction t WHERE t.applied = false AND t.date <= :today")
    List<Transaction> findUnappliedDue(@Param("today") LocalDate today);

    @Query("SELECT COUNT(DISTINCT t.date) FROM Transaction t WHERE t.userId = :userId AND t.date >= :since")
    long countDistinctDatesSince(@Param("userId") Long userId, @Param("since") LocalDate since);

    /* semana ISO (o YEARWEEK(date, 3) do MySQL): ano ISO + numero da semana */
    @Query(value = "SELECT COUNT(DISTINCT TO_CHAR(\"date\", 'IYYY-IW')) FROM \"transaction\" WHERE \"user_id\" = :userId AND \"date\" >= :since", nativeQuery = true)
    long countDistinctWeeksSince(@Param("userId") Long userId, @Param("since") LocalDate since);

    @Query(value = "SELECT COUNT(DISTINCT TO_CHAR(\"date\", 'YYYY-MM')) FROM \"transaction\" WHERE \"user_id\" = :userId AND \"date\" >= :since", nativeQuery = true)
    long countDistinctMonthsSince(@Param("userId") Long userId, @Param("since") LocalDate since);

    @Query("SELECT COUNT(t) FROM Transaction t WHERE t.userId = :userId AND t.date BETWEEN :start AND :end AND t.category IS NULL AND (t.transferPartnerId IS NULL OR t.transferPartnerId = 0)")
    long countUncategorizedInPeriod(@Param("userId") Long userId, @Param("start") LocalDate start, @Param("end") LocalDate end);

    @Query("SELECT COUNT(DISTINCT t.category.id) FROM Transaction t WHERE t.userId = :userId AND t.category IS NOT NULL")
    long countDistinctCategoriesUsed(@Param("userId") Long userId);

    @Query("SELECT MAX(cnt) FROM (SELECT COUNT(t) AS cnt FROM Transaction t WHERE t.userId = :userId GROUP BY t.date) sub")
    Long maxTransactionsOnSameDate(@Param("userId") Long userId);
}
