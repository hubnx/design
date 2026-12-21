<Frame name="Workout of the day" w={1080} h={1080} flex="col" p={52} gap={26} bg="#141619">
  <Frame name="Board ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Frame name="Top split ⇄" w="fill" h="fill" flex="row" gap={24}>
      <Frame name="Session" w="fill" h="fill" flex="col" p={36} gap={14} rounded={24} bg="#FF5A1F" justify="center">
        <Text name="Date" w="fill" size={24} font="Space Grotesk" weight={700} letterSpacing={2} color="#141619">TUE 12 MAY · WOD</Text>
        <Text name="Workout title" w="fill" size={112} font="Bebas Neue" weight={400} lineHeight="92%" color="#141619">18 MIN AMRAP</Text>
        <Text name="Class times" w="fill" size={24} font="Inter" weight={700} color="#141619">Classes 6:30 am &amp; 5:30 pm</Text>
      </Frame>
      <Rectangle name="Gym photo?" w="fill" h="fill" rounded={24} bg={linearGradient([['#3A3F47', 0], ['#5A392C', 0.55], ['#C24B24', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
    </Frame>
    <Frame name="Movements" w="fill" h="hug" flex="col" p={32} gap={18} rounded={24} bg="#22262C">
      <Frame name="Row 1 ⇄" w="fill" h="hug" flex="row" gap={20}>
        <Frame name="Move 1" w="fill" h="hug" flex="row" gap={16} items="center">
          <Text name="Reps 1" size={48} font="Bebas Neue" weight={400} color="#FFB088">12</Text>
          <Text name="Exercise 1" w="fill" size={26} font="Space Grotesk" weight={600} color="#FFFFFF">Kettlebell swings · 16 kg</Text>
        </Frame>
        <Frame name="Move 2" w="fill" h="hug" flex="row" gap={16} items="center">
          <Text name="Reps 2" size={48} font="Bebas Neue" weight={400} color="#FFB088">10</Text>
          <Text name="Exercise 2" w="fill" size={26} font="Space Grotesk" weight={600} color="#FFFFFF">Box jumps · 24 in</Text>
        </Frame>
      </Frame>
      <Frame name="Row 2 ⇄" w="fill" h="hug" flex="row" gap={20}>
        <Frame name="Move 3" w="fill" h="hug" flex="row" gap={16} items="center">
          <Text name="Reps 3" size={48} font="Bebas Neue" weight={400} color="#FFB088">15</Text>
          <Text name="Exercise 3" w="fill" size={26} font="Space Grotesk" weight={600} color="#FFFFFF">Hand-release push-ups</Text>
        </Frame>
        <Frame name="Move 4" w="fill" h="hug" flex="row" gap={16} items="center">
          <Text name="Reps 4" size={48} font="Bebas Neue" weight={400} color="#FFB088">200M</Text>
          <Text name="Exercise 4" w="fill" size={26} font="Space Grotesk" weight={600} color="#FFFFFF">Row or brisk run</Text>
        </Frame>
      </Frame>
      <Text name="Scaling note?" w="fill" size={21} font="Inter" weight={500} color="#CBD2DA">Scale bell weight to keep every round unbroken.</Text>
    </Frame>
  </Frame>
  <Frame name="Gym footer" w="fill" h="hug" flex="row" justify="between" items="center" gap={16}>
    <Text name="Gym location" w="fill" size={23} font="Space Grotesk" weight={700} color="#FFFFFF">Foundry Gym · 14 Mill Rd, Bristol · Drop-in £12</Text>
    <Text name="Coach note?" size={22} font="Inter" weight={500} color="#FFB088">Coach Sam</Text>
  </Frame>
</Frame>
